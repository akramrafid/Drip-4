import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { initiateSslcommerzSession } from "@/lib/adapters/payments/sslcommerz";
import type { AuthUser } from "@/lib/domain/auth";
import { getHydratedCart, getOrCreateCart } from "@/lib/domain/cart-service";
import { getStoreSettingsMap } from "@/lib/domain/catalog-service";
import { getFeatureFlagsMap } from "@/lib/domain/feature-flags";
import {
  getActiveShippingZones,
  getEnabledPaymentMethods,
  getTaxConfig,
  OrderError,
  placeOrder,
} from "@/lib/domain/orders-service";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";
import { getUserLoyaltyBalance } from "@/lib/domain/promotions-service";
import { limitGiftCardGuesses, takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getCurrentUser,
  getGuestCartToken,
  handleApiError,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const optionalEmailSchema = z
  .string()
  .trim()
  .max(180)
  .refine((val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
    message: "Enter a valid email address or leave it blank.",
  });

const checkoutSchema = z.object({
  customerName: z.string().min(2, "Enter your full name.").max(120),
  customerEmail: optionalEmailSchema.optional().default(""),
  customerPhone: z.string().min(7, "Enter a valid phone number.").max(30),
  shippingZoneId: z.string().optional().nullable(),
  deliveryMode: z.enum(["delivery", "pickup"]).optional().default("delivery"),
  paymentMethodCode: z.string().min(1, "Select a payment method."),
  paymentReference: z.string().max(120).optional().nullable(),
  paymentSenderLast4: z.string().max(10).optional().nullable(),
  couponCode: z.string().max(40).optional().nullable(),
  giftCardCode: z.string().max(40).optional().nullable(),
  loyaltyPointsToRedeem: z.number().int().min(0).max(1_000_000).optional().nullable(),
  customerNote: z.string().max(500).optional().nullable(),
  idempotencyKey: z.string().min(8).max(120).optional().nullable(),
  expectedTotalMinor: z.number().int().min(0).optional().nullable(),
  acceptTerms: z.boolean().optional().default(true),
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
    const storeSettings = getStoreSettingsMap();
    const user = await getCurrentUser();
    const loyalty = user ? getUserLoyaltyBalance(user.id) : null;
    return NextResponse.json({
      shippingZones,
      tax,
      paymentMethods,
      featureFlags,
      supportPhone: storeSettings.support_phone || "",
      whatsappNumber: storeSettings.whatsapp_number || "",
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

/** Nothing may wait in here: between reading the bag and placing the order, a double tap would order twice. */
function placeOrderFromBag(
  body: z.infer<typeof checkoutSchema>,
  user: AuthUser | null,
  guestToken: string | null,
): ReturnType<typeof placeOrder> {
  const { cartId } = getOrCreateCart({ userId: user?.id, guestToken });
  const cart = getHydratedCart(cartId);
  if (cart.items.length === 0) {
    throw new OrderError("Your shopping bag is empty.", 400);
  }
  return placeOrder({
    items: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
    customerName: body.customerName,
    customerEmail: body.customerEmail,
    customerPhone: body.customerPhone,
    shippingZoneId: body.shippingZoneId,
    deliveryMode: body.deliveryMode,
    shippingAddress: body.shippingAddress,
    paymentMethodCode: body.paymentMethodCode,
    paymentReference: body.paymentReference,
    paymentSenderLast4: body.paymentSenderLast4,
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
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "bag", "checkout");

    const body = checkoutSchema.parse(await request.json());
    const user = await getCurrentUser();
    const guestToken = await getGuestCartToken();
    const phone = normalizeBangladeshPhone(body.customerPhone) ?? body.customerPhone;
    await limitGiftCardGuesses(request, body.giftCardCode);
    const giveBackOrder = await takeLimit(request, "order", "order", phone);
    let result: ReturnType<typeof placeOrder>;
    try {
      result = placeOrderFromBag(body, user, guestToken);
    } catch (err) {
      // Orders are counted, not tries: a wrong TrxID or a sold-out size must not block the next try.
      giveBackOrder();
      throw err;
    }
    if (result.deduplicated) giveBackOrder();

    revalidateCatalogCache();

    let redirectUrl: string | null = null;
    if (
      !result.deduplicated &&
      result.order.paymentMethodCode === "sslcommerz" &&
      result.order.totalMinor > 0
    ) {
      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
      const session = await initiateSslcommerzSession({
        orderId: result.order.id,
        siteUrl,
        accessKey: result.accessKey,
      });
      redirectUrl = session.gatewayUrl;
    }

    return NextResponse.json(
      {
        order: result.order,
        deduplicated: result.deduplicated,
        accessKey: result.accessKey,
        redirectUrl,
      },
      { status: result.deduplicated ? 200 : 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
