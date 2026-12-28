import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { listPublishedProducts } from "@/lib/domain/catalog-service";
import {
  addToWishlist,
  listUserWishlistProductIds,
  removeFromWishlist,
} from "@/lib/domain/reviews-service";
import { assertSameOrigin, handleApiError, requireAuth } from "@/lib/http/request";

const bodySchema = z.object({
  productId: z.string().min(1),
});

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    const productIds = listUserWishlistProductIds(user.id);
    const all = listPublishedProducts();
    const products = productIds
      .map((id) => all.find((p) => p.id === id))
      .filter(Boolean);
    return NextResponse.json({ productIds, products });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const { productId } = bodySchema.parse(await request.json());
    addToWishlist(user.id, productId);
    const productIds = listUserWishlistProductIds(user.id);
    return NextResponse.json({ productIds }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const { productId } = bodySchema.parse(await request.json());
    removeFromWishlist(user.id, productId);
    const productIds = listUserWishlistProductIds(user.id);
    return NextResponse.json({ productIds });
  } catch (err) {
    return handleApiError(err);
  }
}
