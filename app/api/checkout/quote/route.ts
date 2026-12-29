import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { getHydratedCart, getOrCreateCart } from "@/lib/domain/cart-service";
import { quoteCheckout } from "@/lib/domain/orders-service";
import {
  assertSameOrigin,
  getClientIp,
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
    const ip = getClientIp(request);
    const rl = checkRateLimit(`checkout_quote:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many price checks. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }
    const body = quoteSchema.parse(await request.json());
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId } = getOrCreateCart({ userId: user?.id, guestToken });
    const cart = getHydratedCart(cartId);

    if (cart.items.length === 0) {
      return NextResponse.json({ error: "Your bag is empty." }, { status: 400 });
    }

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
