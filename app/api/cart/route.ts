import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import {
  addOrUpdateCartItem,
  clearCartItems,
  emptyHydratedCart,
  getExistingCart,
  getHydratedCart,
  getOrCreateCart,
} from "@/lib/domain/cart-service";
import {
  assertSameOrigin,
  getClientIp,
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
    const ip = getClientIp(request);
    const rl = checkRateLimit(`cart:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many bag updates. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }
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
    const ip = getClientIp(request);
    const rl = checkRateLimit(`cart:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many bag updates. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }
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
