import type { UserRole } from "@/db/schema";

export type Permission =
  | "admin:access"
  | "products:read"
  | "products:write"
  | "inventory:read"
  | "inventory:write"
  | "orders:read"
  | "orders:write"
  | "orders:refund"
  | "customers:read"
  | "coupons:manage"
  | "reports:read"
  | "reviews:moderate"
  | "cms:manage"
  | "integrations:manage"
  | "settings:read"
  | "settings:write"
  | "staff:manage"
  | "audit:read";

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  owner: [
    "admin:access",
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "orders:read",
    "orders:write",
    "orders:refund",
    "customers:read",
    "coupons:manage",
    "reports:read",
    "reviews:moderate",
    "cms:manage",
    "integrations:manage",
    "settings:read",
    "settings:write",
    "staff:manage",
    "audit:read",
  ],
  admin: [
    "admin:access",
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "orders:read",
    "orders:write",
    "orders:refund",
    "customers:read",
    "coupons:manage",
    "reports:read",
    "reviews:moderate",
    "cms:manage",
    "integrations:manage",
    "settings:read",
    "settings:write",
    "staff:manage",
    "audit:read",
  ],
  store_manager: [
    "admin:access",
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "orders:read",
    "orders:write",
    "customers:read",
    "coupons:manage",
    "reports:read",
    "reviews:moderate",
    "cms:manage",
    "settings:read",
  ],
  order_manager: [
    "admin:access",
    "products:read",
    "inventory:read",
    "orders:read",
    "orders:write",
    "orders:refund",
    "customers:read",
    "reports:read",
    "reviews:moderate",
  ],
  inventory_staff: [
    "admin:access",
    "products:read",
    "inventory:read",
    "inventory:write",
  ],
  customer: [],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isStaffRole(role: UserRole): boolean {
  return hasPermission(role, "admin:access");
}

export function listRolePermissions(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
