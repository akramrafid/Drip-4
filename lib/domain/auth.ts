import crypto from "node:crypto";
import { eq, lt } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  addresses,
  loyaltyLedger,
  orders,
  passwordResetTokens,
  rateLimits,
  reviews,
  sessions,
  users,
  wishlists,
  type UserRole,
} from "@/db/schema";
import { getAuthSecret } from "@/lib/env";
import { hashPassword, verifyPassword } from "./password";
import { hasPermission, isStaffRole, type Permission } from "./rbac";
import { verifyTotpCode } from "./totp";

export const SESSION_COOKIE_NAME = "drip4_session";
export const GUEST_CART_COOKIE_NAME = "drip4_cart";
export const FORBIDDEN_DEFAULT_PASSWORD = "ChangeMe123!";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const LOCKOUT_THRESHOLD = 5;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  totpEnabled?: boolean;
  mustChangePassword?: boolean;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

function hashToken(rawToken: string): string {
  return crypto.createHmac("sha256", getAuthSecret()).update(rawToken).digest("hex");
}

export function validateStaffPassword(password: string): void {
  if (password.length < 12) {
    throw new AuthError("Staff password must be at least 12 characters.", 400);
  }
  if (password === FORBIDDEN_DEFAULT_PASSWORD) {
    throw new AuthError("That default password is not allowed. Choose a unique password.", 400);
  }
}

export function revokeAllUserSessions(userId: string): void {
  const db = getDb();
  db.delete(sessions).where(eq(sessions.userId, userId)).run();
}

export function registerUser(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role?: UserRole;
  mustChangePassword?: boolean;
}): AuthUser {
  const db = getDb();
  const normalizedEmail = input.email.trim().toLowerCase();
  const role: UserRole = input.role ?? "customer";
  if (isStaffRole(role)) {
    validateStaffPassword(input.password);
  } else if (input.password.length < 8) {
    throw new AuthError("Password must be at least 8 characters.", 400);
  }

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

  db.insert(users)
    .values({
      id,
      email: normalizedEmail,
      passwordHash: hashPassword(input.password),
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      role,
      isActive: true,
      mustChangePassword: Boolean(input.mustChangePassword),
      failedLogins: 0,
      lockedUntil: null,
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
    totpEnabled: false,
    mustChangePassword: Boolean(input.mustChangePassword),
  };
}

function recordFailedLoginAttempt(userId: string, currentFailures: number): number {
  const db = getDb();
  const nextFailures = currentFailures + 1;
  const nowMs = Date.now();
  let lockedUntil: string | null = null;
  let retryAfterSec = 0;

  if (nextFailures >= LOCKOUT_THRESHOLD) {
    // Progressive backoff: 60s, 120s, 240s, 480s ... capped at 1 hour
    retryAfterSec = Math.min(3600, 60 * Math.pow(2, nextFailures - LOCKOUT_THRESHOLD));
    lockedUntil = new Date(nowMs + retryAfterSec * 1000).toISOString();
  }

  db.update(users)
    .set({
      failedLogins: nextFailures,
      lockedUntil,
      updatedAt: new Date(nowMs).toISOString(),
    })
    .where(eq(users.id, userId))
    .run();

  return retryAfterSec;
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

  if (!row || !row.isActive) {
    throw new AuthError("Invalid email or password.", 401);
  }

  if (row.lockedUntil) {
    const unlockAt = new Date(row.lockedUntil).getTime();
    if (unlockAt > Date.now()) {
      const waitSec = Math.max(1, Math.ceil((unlockAt - Date.now()) / 1000));
      throw new AuthError(
        `Account temporarily locked after repeated failed attempts. Try again in ${waitSec}s.`,
        429,
      );
    }
  }

  if (!verifyPassword(password, row.passwordHash)) {
    const waitSec = recordFailedLoginAttempt(row.id, row.failedLogins ?? 0);
    if (waitSec > 0) {
      throw new AuthError(
        `Too many failed login attempts. Try again in ${waitSec}s.`,
        429,
      );
    }
    throw new AuthError("Invalid email or password.", 401);
  }

  if (row.totpEnabled && row.totpSecret) {
    if (!totpCode?.trim()) {
      throw new AuthError("MFA_REQUIRED", 401);
    }
    if (!verifyTotpCode(row.totpSecret, totpCode.trim())) {
      const waitSec = recordFailedLoginAttempt(row.id, row.failedLogins ?? 0);
      if (waitSec > 0) {
        throw new AuthError(
          `Too many invalid authenticator attempts. Try again in ${waitSec}s.`,
          429,
        );
      }
      throw new AuthError("Invalid 6-digit authenticator code.", 401);
    }
  }

  if ((row.failedLogins ?? 0) > 0 || row.lockedUntil) {
    db.update(users)
      .set({
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, row.id))
      .run();
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    role: row.role,
    isActive: row.isActive,
    totpEnabled: row.totpEnabled,
    mustChangePassword: row.mustChangePassword,
  };
}

export function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): AuthUser {
  const db = getDb();
  const row = db.select().from(users).where(eq(users.id, userId)).get();
  if (!row || !row.isActive) {
    throw new AuthError("Account not found.", 404);
  }
  if (!verifyPassword(currentPassword, row.passwordHash)) {
    throw new AuthError("Current password is incorrect.", 400);
  }
  if (isStaffRole(row.role)) {
    validateStaffPassword(newPassword);
  } else if (newPassword.length < 8) {
    throw new AuthError("New password must be at least 8 characters.", 400);
  }
  if (newPassword === currentPassword) {
    throw new AuthError("New password must be different from your current password.", 400);
  }

  const now = new Date().toISOString();
  db.update(users)
    .set({
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      failedLogins: 0,
      lockedUntil: null,
      updatedAt: now,
    })
    .where(eq(users.id, userId))
    .run();

  revokeAllUserSessions(userId);

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    role: row.role,
    isActive: row.isActive,
    totpEnabled: row.totpEnabled,
    mustChangePassword: false,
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
    mustChangePassword: user.mustChangePassword,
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
      mustChangePassword: user.mustChangePassword,
    },
  };
}

export function consumePasswordResetToken(rawToken: string, newPassword: string): void {
  const db = getDb();
  const tokenRow = db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, hashToken(rawToken.trim())))
    .get();

  if (!tokenRow || tokenRow.usedAt || new Date(tokenRow.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Reset link is invalid or has expired.", 400);
  }

  const user = db.select().from(users).where(eq(users.id, tokenRow.userId)).get();
  if (!user) {
    throw new AuthError("Reset link is invalid or has expired.", 400);
  }
  if (isStaffRole(user.role)) {
    validateStaffPassword(newPassword);
  } else if (newPassword.length < 8) {
    throw new AuthError("New password must be at least 8 characters.", 400);
  }

  const now = new Date().toISOString();
  db.update(users)
    .set({
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      failedLogins: 0,
      lockedUntil: null,
      updatedAt: now,
    })
    .where(eq(users.id, tokenRow.userId))
    .run();

  db.update(passwordResetTokens)
    .set({ usedAt: now })
    .where(eq(passwordResetTokens.id, tokenRow.id))
    .run();

  revokeAllUserSessions(tokenRow.userId);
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

/**
 * Persistent SQLite-backed fixed-window rate limiter.
 * Survives server restarts so rotating headers or rebooting cannot bypass limits.
 */
export function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const sqlite = getSqlite();
  const db = getDb();
  const now = Date.now();

  return sqlite
    .transaction(() => {
      // Opportunistically clean expired keys occasionally
      if (now % 17 === 0) {
        db.delete(rateLimits).where(lt(rateLimits.resetAt, now)).run();
      }

      const existing = db
        .select()
        .from(rateLimits)
        .where(eq(rateLimits.key, bucketKey))
        .get();

      if (!existing || existing.resetAt <= now) {
        const nextReset = now + windowMs;
        if (existing) {
          db.update(rateLimits)
            .set({ count: 1, resetAt: nextReset })
            .where(eq(rateLimits.key, bucketKey))
            .run();
        } else {
          db.insert(rateLimits)
            .values({ key: bucketKey, count: 1, resetAt: nextReset })
            .run();
        }
        return { allowed: true, retryAfterSec: 0 };
      }

      if (existing.count >= limit) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
      }

      db.update(rateLimits)
        .set({ count: existing.count + 1 })
        .where(eq(rateLimits.key, bucketKey))
        .run();

      return { allowed: true, retryAfterSec: 0 };
    })
    .immediate();
}

export function resetRateLimitsForTests(): void {
  const db = getDb();
  db.delete(rateLimits).run();
}
