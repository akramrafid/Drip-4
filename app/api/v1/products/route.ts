import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { createAdminProduct, listAdminProducts } from "@/lib/domain/catalog-service";
import { authenticateApiKeyHeader } from "@/lib/domain/integrations-service";
import { handleApiError } from "@/lib/http/request";

const v1CreateProductSchema = z.object({
  name: z.string().min(2).max(140),
  slug: z.string().max(80).optional(),
  categoryId: z.string().min(1),
  description: z.string().max(2000).nullable().optional(),
  basePriceMinor: z.number().int().min(100),
  salePriceMinor: z.number().int().min(0).nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    authenticateApiKeyHeader(request.headers.get("authorization"), "products:read");
    const products = listAdminProducts();
    return NextResponse.json({
      version: "v1",
      count: products.length,
      data: products,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const key = authenticateApiKeyHeader(
      request.headers.get("authorization"),
      "products:write",
    );
    const body = v1CreateProductSchema.parse(await request.json());
    const product = createAdminProduct(body, `api_key:${key.keyId}`);
    recordAuditLog({
      actorUserId: null,
      actorEmail: `api-key:${key.name}`,
      actorRole: "api_key",
      action: "v1.product.created",
      entityType: "product",
      entityId: product.id,
      summary: `Partner API key "${key.name}" created product "${product.name}"`,
    });
    return NextResponse.json({ version: "v1", data: product }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
