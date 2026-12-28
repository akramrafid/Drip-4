import { desc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { authenticateApiKeyHeader } from "@/lib/domain/integrations-service";
import { handleApiError } from "@/lib/http/request";

export async function GET(request: Request) {
  await connection();
  try {
    authenticateApiKeyHeader(request.headers.get("authorization"), "orders:read");
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));

    const db = getDb();
    let rows = db.select().from(orders).orderBy(desc(orders.createdAt)).limit(limit).all();
    if (status && status !== "all") {
      rows = rows.filter((r) => r.status === status);
    }
    const hydrated = rows.map((o) => ({
      ...o,
      items: db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).all(),
    }));

    return NextResponse.json({
      version: "v1",
      count: hydrated.length,
      data: hydrated,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
