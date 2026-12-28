import { connection, NextResponse } from "next/server";
import {
  buildAnalyticsReport,
  exportOrdersCsv,
  exportProductsCsv,
} from "@/lib/domain/reports-service";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("reports:read");
    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;
    const exportKind = url.searchParams.get("export");

    if (exportKind === "orders") {
      const csv = exportOrdersCsv({ from, to });
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="drip4-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    if (exportKind === "products") {
      const csv = exportProductsCsv();
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="drip4-products-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    const report = buildAnalyticsReport({ from, to });
    return NextResponse.json({ report });
  } catch (err) {
    return handleApiError(err);
  }
}
