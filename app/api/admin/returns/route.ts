import { connection, NextResponse } from "next/server";
import { listReturnRequestsAdmin } from "@/lib/domain/returns-service";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("orders:read");
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? undefined;
    const returns = listReturnRequestsAdmin(status);
    return NextResponse.json({ returns });
  } catch (err) {
    return handleApiError(err);
  }
}
