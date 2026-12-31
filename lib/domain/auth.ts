import crypto from "node:crypto";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  addresses,
  loyaltyLedger,
  orders,
  passwordResetTokens,
  rateLimits,
  reviews,
  sessions,
  storeSettings,
  users,
  wishlists,
  type UserRole,
} from "@/db/schema";
import { limitText } from "@/lib/copy/limits";
import { getAuthSecret } from "@/lib/env";
import { LIMIT_SETTINGS, parseLimit, type LimitKey } from "./limit-settings";
import { hashPassword, verifyPassword } from "./password";
import { hasPermission, isStaffRole, type Permission } from "./rbac";
import { verifyTotpCode } from "./totp";

export const SESSION_COOKIE_NAME = "drip4_session";
export const GUEST_CART_COOKIE_NAME = "drip4_cart";
export const FORBIDDEN_DEFAULT_PASSWORD = "ChangeMe123!";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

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

export function hashToken(rawToken: string): string {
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

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Counted for 24 hours from the first wrong code.
 * Only someone with the right password gets as far as the two-step code, so a stranger cannot use these up.
 * A new password does not start the count again: a thief who reads the mailbox could ask for reset links for ever.
 */
const WRONG_CODES_PER_DAY = 30;

/** Where `rate_limits` counts the wrong two-step codes of an account. */
export function signInCodeKey(userId: string): string {
  return `signin_code:${userId}`;
}

type LockState = Pick<typeof users.$inferSelect, "id" | "failedLogins" | "lockedUntil">;

function refuseWhileLocked(user: LockState): void {
  const waitSec = Math.ceil((Date.parse(user.lockedUntil ?? "") - Date.now()) / 1000);
  if (waitSec > 0) throw new AuthError(limitText("signIn", waitSec), 429);
}

/** Counts a wrong password or code, and locks the account at the limit. After the wait the count starts again. */
function countWrongTry(user: LockState): void {
  const wrongTries = (user.lockedUntil ? 0 : user.failedLogins) + 1;
  const isLocked = wrongTries >= getLimit("limit_signin_tries");
  const waitSec = getLimit("limit_signin_wait_minutes") * 60;
  const nowMs = Date.now();

  getDb()
    .update(users)
    .set({
      failedLogins: wrongTries,
      lockedUntil: isLocked ? new Date(nowMs + waitSec * 1000).toISOString() : null,
      updatedAt: new Date(nowMs).toISOString(),
    })
    .where(eq(users.id, user.id))
    .run();

  if (isLocked) throw new AuthError(limitText("signIn", waitSec), 429);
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

  refuseWhileLocked(row);

  if (!verifyPassword(password, row.passwordHash)) {
    countWrongTry(row);
    throw new AuthError("Invalid email or password.", 401);
  }

  if (row.totpEnabled && row.totpSecret) {
    if (!totpCode?.trim()) {
      throw new AuthError("MFA_REQUIRED", 401);
    }
    const triesKey = signInCodeKey(row.id);
    const tries = checkRateLimit(triesKey, WRONG_CODES_PER_DAY, DAY_MS);
    if (!tries.allowed) throw new AuthError(limitText("wrongCode", tries.retryAfterSec), 429);
    if (!verifyTotpCode(row.totpSecret, totpCode.trim())) {
      countWrongTry(row);
      throw new AuthError("Invalid 6-digit authenticator code.", 401);
    }
    giveBackRateLimit([triesKey]); // Only wrong codes count.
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
  refuseWhileLocked(row);
  if (!verifyPassword(currentPassword, row.passwordHash)) {
    countWrongTry(row);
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

/** The number that staff saved for this limit, or the standard one. */
export function getLimit(key: LimitKey): number {
  const saved = getDb()
    .select({ value: storeSettings.value })
    .from(storeSettings)
    .where(eq(storeSettings.key, key))
    .get();
  return parseLimit(key, saved?.value) ?? LIMIT_SETTINGS[key].standard;
}

/**
 * Persistent SQLite-backed fixed-window rate limiter.
 * Survives server restarts so rotating headers or rebooting cannot bypass limits.
 * Routes use takeLimit() from lib/http/rate-limit.ts, which knows who is asking.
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

      // A count that was given back to 0 starts again: the time runs from the first try that counts.
      if (!existing || existing.count === 0 || existing.resetAt <= now) {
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

/** Takes one off each count, for a request that in the end did not do what was counted. */
export function giveBackRateLimit(bucketKeys: string[]): void {
  getDb()
    .update(rateLimits)
    .set({ count: sql`${rateLimits.count} - 1` })
    .where(and(inArray(rateLimits.key, bucketKeys), gt(rateLimits.count, 0)))
    .run();
}

export function resetRateLimitsForTests(): void {
  const db = getDb();
  db.delete(rateLimits).run();
}
