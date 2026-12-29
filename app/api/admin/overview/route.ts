import { connection, NextResponse } from "next/server";
import { buildAdminOverviewForRole } from "@/lib/domain/overview-service";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    const actor = await requirePermission("admin:access");
    const overview = buildAdminOverviewForRole(actor.role);
    return NextResponse.json(overview);
  } catch (err) {
    return handleApiError(err);
  }
}
