import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { getHydratedCart, getOrCreateCart } from "@/lib/domain/cart-service";
import { getFeatureFlagsMap } from "@/lib/domain/feature-flags";
import {
  getActiveShippingZones,
  getEnabledPaymentMethods,
  getTaxConfig,
  placeOrder,
} from "@/lib/domain/orders-service";
import { getUserLoyaltyBalance } from "@/lib/domain/promotions-service";
import {
  assertSameOrigin,
  getClientIp,
  getCurrentUser,
  getGuestCartToken,
  handleApiError,
} from "@/lib/http/request";

const checkoutSchema = z.object({
  customerName: z.string().min(2, "Enter your full name.").max(120),
  customerEmail: z.string().email("Enter a valid email address."),
  customerPhone: z.string().min(7, "Enter a valid phone number.").max(30),
  shippingZoneId: z.string().min(1, "Select a shipping method."),
  paymentMethodCode: z.string().min(1, "Select a payment method."),
  paymentReference: z.string().max(120).optional().nullable(),
  couponCode: z.string().max(40).optional().nullable(),
  giftCardCode: z.string().max(40).optional().nullable(),
  loyaltyPointsToRedeem: z.number().int().min(0).max(1_000_000).optional().nullable(),
  customerNote: z.string().max(500).optional().nullable(),
  idempotencyKey: z.string().min(8).max(120).optional().nullable(),
  expectedTotalMinor: z.number().int().min(0).optional().nullable(),
  acceptTerms: z.literal(true, {
    message: "Please accept the store terms before placing your order.",
  }),
  shippingAddress: z.object({
    recipientName: z.string().min(2).max(120),
    phone: z.string().min(7).max(30),
    division: z.string().min(2).max(60),
    district: z.string().min(2).max(60),
    area: z.string().min(2).max(80),
    streetAddress: z.string().min(4, "Enter street / house / road details.").max(250),
    postalCode: z.string().max(20).optional(),
  }),
});

export async function GET() {
  await connection();
  try {
    const shippingZones = getActiveShippingZones();
    const tax = getTaxConfig();
    const paymentMethods = getEnabledPaymentMethods();
    const featureFlags = getFeatureFlagsMap();
    const user = await getCurrentUser();
    const loyalty = user ? getUserLoyaltyBalance(user.id) : null;
    return NextResponse.json({
      shippingZones,
      tax,
      paymentMethods,
      featureFlags,
      loyalty: loyalty
        ? {
            balance: loyalty.balance,
            pointValueMinor: loyalty.pointValueMinor,
            enabled: loyalty.enabled,
          }
        : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`checkout:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many checkout requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const body = checkoutSchema.parse(await request.json());
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const { cartId } = getOrCreateCart({ userId: user?.id, guestToken });
    const cart = getHydratedCart(cartId);

    if (cart.items.length === 0) {
      return NextResponse.json(
        { error: "Your shopping bag is empty." },
        { status: 400 },
      );
    }

    const result = placeOrder({
      items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      customerName: body.customerName,
      customerEmail: body.customerEmail,
      customerPhone: body.customerPhone,
      shippingZoneId: body.shippingZoneId,
      shippingAddress: body.shippingAddress,
      paymentMethodCode: body.paymentMethodCode,
      paymentReference: body.paymentReference,
      couponCode: body.couponCode,
      giftCardCode: body.giftCardCode,
      loyaltyPointsToRedeem: body.loyaltyPointsToRedeem,
      reservationSessionKey: user?.id ?? guestToken ?? cartId,
      customerNote: body.customerNote,
      idempotencyKey: body.idempotencyKey,
      expectedTotalMinor: body.expectedTotalMinor,
      userId: user?.id ?? null,
      clearCartId: cartId,
      actorUserId: user?.id ?? null,
    });

    return NextResponse.json(
      { order: result.order, deduplicated: result.deduplicated },
      { status: result.deduplicated ? 200 : 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
