import { desc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { products, productVariants, stockMovements } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { adjustVariantStock, listActiveStockReservations } from "@/lib/domain/inventory";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const adjustSchema = z.object({
  variantId: z.string().min(1),
  delta: z.number().int().refine((v) => v !== 0, "Delta cannot be zero."),
  note: z.string().max(240).optional(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("inventory:read");
    ensureSeededOnce();
    const db = getDb();

    const rows = db
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        size: productVariants.size,
        color: productVariants.color,
        stockQuantity: productVariants.stockQuantity,
        lowStockThreshold: productVariants.lowStockThreshold,
        allowBackorder: productVariants.allowBackorder,
        isActive: productVariants.isActive,
        updatedAt: productVariants.updatedAt,
        productId: products.id,
        productName: products.name,
        productSlug: products.slug,
        productImage: products.frontImage,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .all();

    const movements = db
      .select()
      .from(stockMovements)
      .orderBy(desc(stockMovements.createdAt))
      .limit(80)
      .all();

    const variantMap = new Map(rows.map((r) => [r.variantId, r]));
    const enrichedMovements = movements.map((m) => ({
      ...m,
      sku: variantMap.get(m.variantId)?.sku ?? "Unknown SKU",
      productName: variantMap.get(m.variantId)?.productName ?? "Product",
      size: variantMap.get(m.variantId)?.size ?? "",
    }));

    const reservations = listActiveStockReservations().map((r) => ({
      ...r,
      sku: variantMap.get(r.variantId)?.sku ?? "Unknown SKU",
      productName: variantMap.get(r.variantId)?.productName ?? "Product",
      size: variantMap.get(r.variantId)?.size ?? "",
    }));

    return NextResponse.json({
      variants: rows.sort((a, b) => a.stockQuantity - b.stockQuantity),
      movements: enrichedMovements,
      reservations,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("inventory:write");
    const body = adjustSchema.parse(await request.json());

    const result = adjustVariantStock({
      variantId: body.variantId,
      delta: body.delta,
      note: body.note,
      actorUserId: actor.id,
    });

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "inventory.adjusted",
      entityType: "product_variant",
      entityId: result.variantId,
      summary: `Adjusted ${result.sku} by ${body.delta > 0 ? `+${body.delta}` : body.delta} -> balance ${result.balanceAfter}`,
      metadata: { delta: body.delta, note: body.note },
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    return NextResponse.json({ adjustment: result });
  } catch (err) {
    return handleApiError(err);
  }
}
