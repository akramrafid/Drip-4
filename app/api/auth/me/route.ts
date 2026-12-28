import { connection, NextResponse } from "next/server";
import { isStaffRole, listRolePermissions } from "@/lib/domain/rbac";
import { getCurrentUser } from "@/lib/http/request";

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null, permissions: [], isStaff: false });
  }
  return NextResponse.json({
    user,
    isStaff: isStaffRole(user.role),
    permissions: listRolePermissions(user.role),
  });
}
