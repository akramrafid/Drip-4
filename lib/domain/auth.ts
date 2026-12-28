import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  addresses,
  loyaltyLedger,
  orders,
  passwordResetTokens,
  reviews,
  sessions,
  users,
  wishlists,
  type UserRole,
} from "@/db/schema";
import { hashPassword, verifyPassword } from "./password";
import { hasPermission, type Permission } from "./rbac";
import { verifyTotpCode } from "./totp";

export const SESSION_COOKIE_NAME = "drip4_session";
export const GUEST_CART_COOKIE_NAME = "drip4_cart";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  totpEnabled?: boolean;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

function hashToken(rawToken: string): string {
  const secret = process.env.AUTH_SECRET || "drip4-dev-local-session-secret-change-in-prod";
  return crypto.createHmac("sha256", secret).update(rawToken).digest("hex");
}

export function registerUser(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role?: UserRole;
}): AuthUser {
  const db = getDb();
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .get();
  if (existing) {
    throw new AuthError("An account with this email already exists.", 409);
  }
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const role: UserRole = input.role ?? "customer";

  db.insert(users)
    .values({
      id,
      email: normalizedEmail,
      passwordHash: hashPassword(input.password),
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    id,
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    phone: input.phone?.trim() || null,
    role,
    isActive: true,
  };
}

export function authenticateUser(
  email: string,
  password: string,
  totpCode?: string | null,
): AuthUser {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .get();

  if (!row || !row.isActive || !verifyPassword(password, row.passwordHash)) {
    throw new AuthError("Invalid email or password.", 401);
  }

  if (row.totpEnabled && row.totpSecret) {
    if (!totpCode?.trim()) {
      const err = new AuthError("MFA_REQUIRED", 401);
      throw err;
    }
    if (!verifyTotpCode(row.totpSecret, totpCode.trim())) {
      throw new AuthError("Invalid 6-digit authenticator code.", 401);
    }
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    role: row.role,
    isActive: row.isActive,
    totpEnabled: row.totpEnabled,
  };
}

export function createSession(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
): { rawToken: string; expiresAt: string } {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.insert(sessions)
    .values({
      id: crypto.randomUUID(),
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
      createdAt: now.toISOString(),
    })
    .run();

  return { rawToken, expiresAt };
}

export function getSessionUserByToken(rawToken: string | undefined | null): AuthUser | null {
  if (!rawToken) return null;
  const db = getDb();
  const hashed = hashToken(rawToken);
  const sess = db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, hashed))
    .get();

  if (!sess) return null;
  if (new Date(sess.expiresAt).getTime() <= Date.now()) {
    db.delete(sessions).where(eq(sessions.id, sess.id)).run();
    return null;
  }

  const user = db
    .select()
    .from(users)
    .where(eq(users.id, sess.userId))
    .get();

  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    totpEnabled: user.totpEnabled,
  };
}

export function createPasswordResetToken(email: string): {
  rawToken: string;
  user: AuthUser;
  expiresAt: string;
} | null {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const user = db.select().from(users).where(eq(users.email, normalizedEmail)).get();
  if (!user || !user.isActive) return null;

  const rawToken = crypto.randomBytes(24).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

  db.insert(passwordResetTokens)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
      createdAt: now.toISOString(),
    })
    .run();

  return {
    rawToken,
    expiresAt,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      totpEnabled: user.totpEnabled,
    },
  };
}

export function consumePasswordResetToken(rawToken: string, newPassword: string): void {
  if (newPassword.length < 8) {
    throw new AuthError("New password must be at least 8 characters.", 400);
  }
  const db = getDb();
  const tokenRow = db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, hashToken(rawToken.trim())))
    .get();

  if (!tokenRow || tokenRow.usedAt || new Date(tokenRow.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Reset token is invalid or has expired.", 400);
  }

  const now = new Date().toISOString();
  db.update(users)
    .set({ passwordHash: hashPassword(newPassword), updatedAt: now })
    .where(eq(users.id, tokenRow.userId))
    .run();

  db.update(passwordResetTokens)
    .set({ usedAt: now })
    .where(eq(passwordResetTokens.id, tokenRow.id))
    .run();

  // Revoke existing sessions on password reset
  db.delete(sessions).where(eq(sessions.userId, tokenRow.userId)).run();
}

export function exportCustomerPrivacyData(userId: string) {
  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!user) throw new AuthError("Account not found.", 404);
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      createdAt: user.createdAt,
    },
    addresses: db.select().from(addresses).where(eq(addresses.userId, userId)).all(),
    orders: db.select().from(orders).where(eq(orders.userId, userId)).all(),
    wishlist: db.select().from(wishlists).where(eq(wishlists.userId, userId)).all(),
    reviews: db.select().from(reviews).where(eq(reviews.userId, userId)).all(),
    loyaltyLedger: db.select().from(loyaltyLedger).where(eq(loyaltyLedger.userId, userId)).all(),
  };
}

export function revokeSession(rawToken: string | undefined | null): void {
  if (!rawToken) return;
  const db = getDb();
  db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken))).run();
}

export function assertPermission(user: AuthUser | null, permission: Permission): AuthUser {
  if (!user) {
    throw new AuthError("Authentication required.", 401);
  }
  if (!hasPermission(user.role, permission)) {
    throw new AuthError("You do not have permission to perform this action.", 403);
  }
  return user;
}

// Lightweight in-memory sliding-window rate limiter for auth & checkout endpoints
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entries = (rateBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (entries.length >= limit) {
    const oldest = entries[0] ?? now;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }
  entries.push(now);
  rateBuckets.set(bucketKey, entries);
  return { allowed: true, retryAfterSec: 0 };
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
}
