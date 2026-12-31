import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  addOrUpdateCartItem,
  clearCartItems,
  emptyHydratedCart,
  getExistingCart,
  getHydratedCart,
  getOrCreateCart,
} from "@/lib/domain/cart-service";
import { ensureVisitorId, takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getCurrentUser,
  getGuestCartToken,
  handleApiError,
  setGuestCartCookie,
} from "@/lib/http/request";

const addSchema = z.object({
  variantId: z.string().min(1),
  delta: z.number().int().min(-50).max(50).optional(),
  quantity: z.number().int().min(0).max(50).optional(),
});

export async function GET() {
  await connection();
  try {
    // Every shop page asks for the bag when it opens, so a new browser gets its visitor cookie here.
    await ensureVisitorId();
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const existing = getExistingCart({
      userId: user?.id,
      guestToken,
    });
    if (!existing) {
      return NextResponse.json({ cart: emptyHydratedCart() });
    }
    const cart = getHydratedCart(existing.cartId);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "bag", "cart");
    const body = addSchema.parse(await request.json());
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId, createdGuestToken } = getOrCreateCart({
      userId: user?.id,
      guestToken,
    });
    const cart = addOrUpdateCartItem({
      cartId,
      variantId: body.variantId,
      delta: body.delta,
      quantity: body.quantity,
    });
    const res = NextResponse.json({ cart });
    if (createdGuestToken) setGuestCartCookie(res, createdGuestToken);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  return POST(request);
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "bag", "cart");
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId, createdGuestToken } = getOrCreateCart({
      userId: user?.id,
      guestToken,
    });
    clearCartItems(cartId);
    const cart = getHydratedCart(cartId);
    const res = NextResponse.json({ cart });
    if (createdGuestToken) setGuestCartCookie(res, createdGuestToken);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
