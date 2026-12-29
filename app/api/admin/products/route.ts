import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  createAdminProduct,
  listAdminProducts,
  listAllCategories,
} from "@/lib/domain/catalog-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const variantSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(2).max(64),
  size: z.string().min(1).max(20),
  color: z.string().max(40).optional(),
  priceMinor: z.number().int().min(0).nullable().optional(),
  stockQuantity: z.number().int().min(0).max(100000),
  lowStockThreshold: z.number().int().min(0).max(1000).optional(),
  allowBackorder: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const createProductSchema = z.object({
  name: z.string().min(2, "Product name is required.").max(140),
  slug: z.string().max(80).optional(),
  categoryId: z.string().min(1, "Select a category."),
  shortDescription: z.string().max(300).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  garmentKind: z.enum(["tee", "knit", "hoodie", "shirt", "jacket", "coat"]).optional(),
  colorHex: z.string().max(20).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  featured: z.boolean().optional(),
  showOnRail: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  basePriceMinor: z.number().int().min(100, "Price must be at least ৳1."),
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
  variants: z.array(variantSchema).optional(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("products:read");
    const products = listAdminProducts();
    const categories = listAllCategories();
    return NextResponse.json({ products, categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("products:write");
    const body = createProductSchema.parse(await request.json());
    const product = createAdminProduct(body, actor.id);

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "product.created",
      entityType: "product",
      entityId: product.id,
      summary: `Created product "${product.name}" (${product.priceFormatted})`,
      ipAddress: getClientIp(request),
    });

    revalidateCatalogCache();
    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
