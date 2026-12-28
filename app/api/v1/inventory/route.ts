import { asc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { products, productVariants } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { authenticateApiKeyHeader } from "@/lib/domain/integrations-service";
import { adjustVariantStock } from "@/lib/domain/inventory";
import { handleApiError } from "@/lib/http/request";

const patchInventorySchema = z.object({
  sku: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, "Delta cannot be zero."),
  note: z.string().max(240).optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    authenticateApiKeyHeader(request.headers.get("authorization"), "inventory:read");
    const db = getDb();
    const rows = db
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        size: productVariants.size,
        stockQuantity: productVariants.stockQuantity,
        lowStockThreshold: productVariants.lowStockThreshold,
        productName: products.name,
        productSlug: products.slug,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .orderBy(asc(productVariants.sku))
      .all();

    return NextResponse.json({
      version: "v1",
      count: rows.length,
      data: rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const key = authenticateApiKeyHeader(
      request.headers.get("authorization"),
      "inventory:write",
    );
    const body = patchInventorySchema.parse(await request.json());
    const db = getDb();
    const variant = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.sku, body.sku.trim()))
      .get();
    if (!variant) {
      return NextResponse.json({ error: `SKU "${body.sku}" not found.` }, { status: 404 });
    }

    const updated = adjustVariantStock({
      variantId: variant.id,
      delta: body.delta,
      note: body.note || `Partner API key "${key.name}" adjustment`,
      actorUserId: null,
    });

    recordAuditLog({
      actorUserId: null,
      actorEmail: `api-key:${key.name}`,
      actorRole: "api_key",
      action: "v1.inventory.adjusted",
      entityType: "variant",
      entityId: variant.id,
      summary: `Partner API "${key.name}" adjusted ${updated.sku} by ${body.delta} (balance: ${updated.balanceAfter})`,
    });

    return NextResponse.json({ version: "v1", data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
