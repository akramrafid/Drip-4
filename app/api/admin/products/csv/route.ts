import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { exportProductsCsv, importProductsCsv } from "@/lib/domain/reports-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const importSchema = z.object({
  csv: z.string().min(5, "Paste CSV content to import.").max(2_000_000),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("products:read");
    const csv = exportProductsCsv();
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="drip4-catalog-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");
    const { csv } = importSchema.parse(await request.json());
    const result = importProductsCsv(csv, actor.id);

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "products.csv_imported",
      entityType: "product",
      summary: `CSV imported: ${result.createdProducts} created, ${result.updatedVariants} variants updated`,
      metadata: result,
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
