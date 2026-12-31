import { NextResponse } from "next/server";
import { z } from "zod";
import { getHydratedCart, getOrCreateCart } from "@/lib/domain/cart-service";
import { quoteCheckout } from "@/lib/domain/orders-service";
import { limitGiftCardGuesses, takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getCurrentUser,
  getGuestCartToken,
  handleApiError,
} from "@/lib/http/request";

const quoteSchema = z.object({
  shippingZoneId: z.string().optional().nullable(),
  deliveryMode: z.enum(["delivery", "pickup"]).optional(),
  shippingAddress: z
    .object({
      district: z.string().max(60).optional().nullable(),
      area: z.string().max(80).optional().nullable(),
    })
    .optional()
    .nullable(),
  couponCode: z.string().max(40).optional().nullable(),
  giftCardCode: z.string().max(40).optional().nullable(),
  loyaltyPointsToRedeem: z.number().int().min(0).max(1_000_000).optional().nullable(),
  customerEmail: z
    .string()
    .trim()
    .max(180)
    .optional()
    .nullable(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "bag", "quote");
    const body = quoteSchema.parse(await request.json());
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId } = getOrCreateCart({ userId: user?.id, guestToken });
    const cart = getHydratedCart(cartId);

    if (cart.items.length === 0) {
      return NextResponse.json({ error: "Your bag is empty." }, { status: 400 });
    }

    await limitGiftCardGuesses(request, body.giftCardCode);
    const quote = quoteCheckout({
      items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      shippingZoneId: body.shippingZoneId,
      deliveryMode: body.deliveryMode,
      shippingAddress: body.shippingAddress,
      couponCode: body.couponCode,
      giftCardCode: body.giftCardCode,
      loyaltyPointsToRedeem: body.loyaltyPointsToRedeem,
      customerEmail: body.customerEmail || user?.email || null,
      userId: user?.id ?? null,
    });

    return NextResponse.json(quote);
  } catch (err) {
    return handleApiError(err);
  }
}
