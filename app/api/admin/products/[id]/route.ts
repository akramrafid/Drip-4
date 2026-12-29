import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  deleteAdminProduct,
  getAdminProductById,
  updateAdminProduct,
} from "@/lib/domain/catalog-service";
import { dispatchOutboundWebhook } from "@/lib/domain/integrations-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const patchProductSchema = z.object({
  name: z.string().min(2).max(140).optional(),
  slug: z.string().max(80).optional(),
  categoryId: z.string().min(1).optional(),
  shortDescription: z.string().max(300).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  garmentKind: z.enum(["tee", "knit", "hoodie", "shirt", "jacket", "coat"]).optional(),
  colorHex: z.string().max(20).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  featured: z.boolean().optional(),
  showOnRail: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  basePriceMinor: z.number().int().min(100).optional(),
  salePriceMinor: z.number().int().min(0).nullable().optional(),
  saleStartsAt: z.string().nullable().optional(),
  saleEndsAt: z.string().nullable().optional(),
  details: z.array(z.string().max(60)).max(12).optional(),
  frontImage: z.string().max(500).nullable().optional(),
  backImage: z.string().max(500).nullable().optional(),
  sideImage: z.string().max(500).nullable().optional(),
  seoTitle: z.string().max(160).nullable().optional(),
  seoDescription: z.string().max(320).nullable().optional(),
  gallery: z
    .array(
      z.object({
        url: z.string().min(1).max(500),
        alt: z.string().max(200),
        label: z.string().max(80).nullable().optional(),
        width: z.number().int().min(1).max(10000).nullable().optional(),
        height: z.number().int().min(1).max(10000).nullable().optional(),
      }),
    )
    .optional(),
  variants: z
    .array(
      z.object({
        id: z.string().optional(),
        sku: z.string().min(2).max(64),
        size: z.string().min(1).max(20),
        color: z.string().max(40).optional(),
        priceMinor: z.number().int().min(0).nullable().optional(),
        stockQuantity: z.number().int().min(0).max(100000),
        lowStockThreshold: z.number().int().min(0).max(1000).optional(),
        allowBackorder: z.boolean().optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  try {
    await requirePermission("products:read");
    const { id } = await context.params;
    const product = getAdminProductById(id);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    revalidateCatalogCache();
    return NextResponse.json({ product });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");
    const { id } = await context.params;
    const body = patchProductSchema.parse(await request.json());
    const product = updateAdminProduct(id, body, actor.id);

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "product.updated",
      entityType: "product",
      entityId: product.id,
      summary: `Updated product "${product.name}" (${product.status}, ${product.priceFormatted})`,
      ipAddress: getClientIp(request),
    });

    void dispatchOutboundWebhook("product.updated", {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      status: product.status,
      effectivePriceMinor: product.effectivePriceMinor,
    });

    revalidateCatalogCache();
    return NextResponse.json({ product });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");
    const { id } = await context.params;
    const prev = getAdminProductById(id);
    if (!prev) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    const { searchParams } = new URL(request.url);
    const permanent = searchParams.get("mode") === "permanent";
    const result = deleteAdminProduct(id, { permanent });

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: result.action === "deleted" ? "product.deleted" : "product.archived",
      entityType: "product",
      entityId: id,
      summary:
        result.action === "deleted"
          ? `Permanently deleted draft product "${prev.name}"`
          : `Archived product "${prev.name}"`,
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    return NextResponse.json({ ok: true, action: result.action });
  } catch (err) {
    if (err instanceof Error && (err.message.includes("draft") || err.message.includes("order history"))) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
