import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users, type UserRole } from "@/db/schema";
import { recordAuditLog } from "./audit";
import {
  assertPermission,
  AuthError,
  registerUser,
  revokeAllUserSessions,
  validateStaffPassword,
  type AuthUser,
} from "./auth";
import { hashPassword } from "./password";

export function listStaffAccounts(actor: AuthUser | null) {
  assertPermission(actor, "staff:manage");
  const db = getDb();
  const rows = db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      role: users.role,
      isActive: users.isActive,
      totpEnabled: users.totpEnabled,
      mustChangePassword: users.mustChangePassword,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .all();

  return rows.filter((u) => u.role !== "customer");
}

export function createStaffAccount(
  actor: AuthUser | null,
  input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    role: Exclude<UserRole, "customer">;
  },
  ipAddress?: string | null,
) {
  const authorized = assertPermission(actor, "staff:manage");

  if (input.role === "owner" && authorized.role !== "owner") {
    throw new AuthError("Only a store owner can create another owner account.", 403);
  }

  validateStaffPassword(input.password);
  const created = registerUser({ ...input, mustChangePassword: true });

  recordAuditLog({
    actorUserId: authorized.id,
    actorEmail: authorized.email,
    actorRole: authorized.role,
    action: "staff.created",
    entityType: "user",
    entityId: created.id,
    summary: `Created staff account ${created.email} (${created.role})`,
    ipAddress: ipAddress ?? null,
  });

  return created;
}

export function updateStaffAccount(
  actor: AuthUser | null,
  input: {
    userId: string;
    role?: UserRole;
    isActive?: boolean;
    newPassword?: string;
  },
  ipAddress?: string | null,
) {
  const authorized = assertPermission(actor, "staff:manage");
  const db = getDb();
  const target = db.select().from(users).where(eq(users.id, input.userId)).get();
  if (!target) {
    throw new AuthError("Staff user not found.", 404);
  }

  // Rule 1: Nobody may change their own role or deactivate themselves
  if (input.userId === authorized.id) {
    if (input.isActive === false) {
      throw new AuthError("You cannot deactivate your own active account.", 400);
    }
    if (input.role !== undefined && input.role !== target.role) {
      throw new AuthError("You cannot change your own role.", 403);
    }
  }

  // Rule 2: Only an owner can promote to owner, modify an owner, or deactivate an owner
  const touchesOwner = target.role === "owner" || input.role === "owner";
  if (touchesOwner && authorized.role !== "owner") {
    throw new AuthError("Only a store owner can create, change, or remove an owner account.", 403);
  }

  // Rule 3: The last active owner cannot be demoted or deactivated
  const removingActiveOwner =
    target.role === "owner" &&
    target.isActive &&
    ((input.role !== undefined && input.role !== "owner") || input.isActive === false);

  if (removingActiveOwner) {
    const activeOwners = db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "owner"), eq(users.isActive, true)))
      .all();
    if (activeOwners.length <= 1) {
      throw new AuthError("Cannot demote or deactivate the last active store owner.", 400);
    }
  }

  if (input.newPassword) {
    validateStaffPassword(input.newPassword);
  }

  const nextRole = input.role ?? target.role;
  const nextActive = input.isActive ?? target.isActive;
  const changedSecurity =
    nextRole !== target.role || nextActive !== target.isActive || Boolean(input.newPassword);

  db.update(users)
    .set({
      role: nextRole,
      isActive: nextActive,
      ...(input.newPassword
        ? { passwordHash: hashPassword(input.newPassword), mustChangePassword: true }
        : {}),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, target.id))
    .run();

  if (changedSecurity) {
    revokeAllUserSessions(target.id);
  }

  recordAuditLog({
    actorUserId: authorized.id,
    actorEmail: authorized.email,
    actorRole: authorized.role,
    action: "staff.updated",
    entityType: "user",
    entityId: target.id,
    summary: `Updated staff ${target.email} -> role=${nextRole}, active=${nextActive}${input.newPassword ? ", password reset" : ""}`,
    ipAddress: ipAddress ?? null,
  });

  return { ok: true, role: nextRole, isActive: nextActive };
}
