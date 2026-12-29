import { connection, NextResponse } from "next/server";
import { isStaffRole, listRolePermissions } from "@/lib/domain/rbac";
import { isProductionRuntime } from "@/lib/env";
import { getCurrentUser } from "@/lib/http/request";

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({
      user: null,
      permissions: [],
      isStaff: false,
      mustChangePassword: false,
      mfaSetupRequired: false,
    });
  }
  const mustChangePassword = Boolean(user.mustChangePassword);
  const mfaSetupRequired =
    isProductionRuntime() &&
    (user.role === "owner" || user.role === "admin") &&
    !user.totpEnabled;

  return NextResponse.json({
    user,
    isStaff: isStaffRole(user.role),
    permissions: listRolePermissions(user.role),
    mustChangePassword,
    mfaSetupRequired,
  });
}
