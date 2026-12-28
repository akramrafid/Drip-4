import { desc } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    await requirePermission("audit:read");
    const db = getDb();
    const logs = db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(120)
      .all();
    return NextResponse.json({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}
