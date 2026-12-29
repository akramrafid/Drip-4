import crypto from "node:crypto";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  cartItems,
  carts,
  couponRedemptions,
  coupons,
  orderEvents,
  orderItems,
  orders,
  paymentAttempts,
  paymentMethods,
  products,
  productVariants,
  refunds,
  shipments,
  shippingZones,
  taxSettings,
  type FulfillmentStatus,
  type OrderStatus,
  type PaymentStatus,
} from "@/db/schema";
import {
  sendNotificationEvent,
  sendOrderLifecycleNotification,
} from "@/lib/adapters/notifications";
import { resolvePaymentInitiation } from "@/lib/adapters/payments";
import { recordAuditLog } from "./audit";
import { resolveShippingZoneCodeForAddress } from "./bangladesh-locations";
import { ensureSeededOnce, getStoreSettingsMap } from "./catalog-service";
import {
  getCodBlockedMessage,
  getCodOpenLimitMessage,
  getPhoneOrderHistory,
  isPhoneBlocked,
  shouldRequireCodConfirmation,
} from "./cod-service";
import { getDhakaDayCompact } from "./dates";
import { dispatchOutboundWebhook } from "./integrations-service";
import { deductVariantStockWithinTx } from "./inventory";
import { formatMoneyMinor, formatTkMinor } from "./money";
import {
  maybeAwardOrderLoyaltyPointsWithinTx,
  restoreOrderStockWithinTx,
  reverseOrderBenefitsWithinTx,
} from "./order-benefits";
import { validateOrderTransition } from "./order-state";
import { isManualPaymentMethodReady } from "./payments-config";
import { maskName, maskPhone, normalizeBangladeshPhone, toAsciiDigits } from "./phone";
import { calculateAuthoritativeTotals, getEffectiveVariantPriceMinor } from "./pricing";
import {
  applyLoyaltyDeltaWithinTx,
  deductGiftCardWithinTx,
  getLoyaltyConfig,
  getUserLoyaltyBalance,
  resolveCouponForCheckout,
  validateGiftCardForCheckout,
} from "./promotions-service";

export interface ShippingAddressInput {
  recipientName: string;
  phone: string;
  division: string;
  district: string;
  area: string;
  streetAddress: string;
  postalCode?: string;
}

export interface PlaceOrderInput {
  items: { variantId: string; quantity: number }[];
  customerName: string;
  customerEmail?: string | null;
  customerPhone: string;
  shippingAddress: ShippingAddressInput;
  shippingZoneId?: string | null;
  deliveryMode?: "delivery" | "pickup";
  paymentMethodCode: string;
  paymentReference?: string | null;
  paymentSenderLast4?: string | null;
  couponCode?: string | null;
  giftCardCode?: string | null;
  loyaltyPointsToRedeem?: number | null;
  reservationSessionKey?: string | null;
  customerNote?: string | null;
  idempotencyKey?: string | null;
  expectedTotalMinor?: number | null;
  userId?: string | null;
  clearCartId?: string | null;
  actorUserId?: string | null;
  orderNumberSuffixGenerator?: () => string;
}

export interface QuoteCheckoutInput {
  items: { variantId: string; quantity: number }[];
  shippingZoneId?: string | null;
  deliveryMode?: "delivery" | "pickup";
  shippingAddress?: {
    district?: string | null;
    area?: string | null;
  } | null;
  couponCode?: string | null;
  giftCardCode?: string | null;
  loyaltyPointsToRedeem?: number | null;
  customerEmail?: string | null;
  userId?: string | null;
}

/**
 * Task 3.2: Server-authoritative shipping zone resolution.
 * Whenever a delivery address (district/area) or deliveryMode is supplied,
 * the server derives the zone strictly from Bangladesh location rules and ignores
 * any client-spoofed shippingZoneId.
 */
export function resolveAuthoritativeShippingZone(params: {
  shippingZoneId?: string | null;
  deliveryMode?: "delivery" | "pickup";
  district?: string | null;
  area?: string | null;
}) {
  const db = getDb();
  const hasAddressContext =
    params.deliveryMode === "pickup" ||
    Boolean(params.district?.trim()) ||
    Boolean(params.area?.trim());

  if (hasAddressContext) {
    const derivedCode = resolveShippingZoneCodeForAddress({
      district: params.district,
      area: params.area,
      deliveryMode: params.deliveryMode,
    });
    const byCode = db
      .select()
      .from(shippingZones)
      .where(and(eq(shippingZones.code, derivedCode), eq(shippingZones.isActive, true)))
      .get();
    if (byCode) return byCode;
  }

  if (params.shippingZoneId) {
    const byId = db
      .select()
      .from(shippingZones)
      .where(eq(shippingZones.id, params.shippingZoneId))
      .get();
    if (byId && byId.isActive) return byId;
  }

  throw new OrderError("Selected shipping method is unavailable.", 400);
}

/**
 * Computes an authoritative server-side checkout quote without mutating inventory or balances.
 */
export function quoteCheckout(input: QuoteCheckoutInput) {
  ensureSeededOnce();
  if (!input.items || input.items.length === 0) {
    throw new OrderError("Your bag is empty.", 400);
  }
  const db = getDb();
  const zone = resolveAuthoritativeShippingZone({
    shippingZoneId: input.shippingZoneId,
    deliveryMode: input.deliveryMode,
    district: input.shippingAddress?.district,
    area: input.shippingAddress?.area,
  });
  const tax = getTaxConfig();
  const now = new Date();

  const resolved: {
    productId: string;
    categoryId: string;
    variantId: string;
    unitPriceMinor: number;
    quantity: number;
  }[] = [];

  for (const line of input.items) {
    const variant = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, line.variantId))
      .get();
    if (!variant || !variant.isActive) {
      throw new OrderError("One of the items in your bag is unavailable.", 404);
    }
    const product = db
      .select()
      .from(products)
      .where(eq(products.id, variant.productId))
      .get();
    if (!product || product.status !== "published") {
      throw new OrderError("One of the products in your bag is unpublished.", 404);
    }
    resolved.push({
      productId: product.id,
      categoryId: product.categoryId,
      variantId: variant.id,
      unitPriceMinor: getEffectiveVariantPriceMinor(product, variant.priceMinor, now),
      quantity: line.quantity,
    });
  }

  let couponRow: typeof coupons.$inferSelect | null = null;
  let couponEligibleSubtotalMinor: number | undefined;
  if (input.couponCode?.trim()) {
    const couponCheck = resolveCouponForCheckout({
      code: input.couponCode,
      lines: resolved.map((l) => ({
        productId: l.productId,
        categoryId: l.categoryId,
        lineTotalMinor: l.unitPriceMinor * l.quantity,
      })),
      customerEmail: input.customerEmail,
      userId: input.userId,
      now,
    });
    couponRow = couponCheck.coupon;
    couponEligibleSubtotalMinor = couponCheck.eligibleSubtotalMinor;
  }

  let loyaltyPointsApplied = 0;
  let loyaltyDiscountMinor = 0;
  if (input.loyaltyPointsToRedeem && input.loyaltyPointsToRedeem > 0 && input.userId) {
    const loyaltyCfg = getLoyaltyConfig();
    if (!loyaltyCfg.enabled) {
      throw new OrderError("Loyalty point redemption is currently disabled.", 400);
    }
    const bal = getUserLoyaltyBalance(input.userId);
    const requested = Math.trunc(input.loyaltyPointsToRedeem);
    if (requested > bal.balance) {
      throw new OrderError(`You only have ${bal.balance} loyalty points available.`, 400);
    }
    loyaltyPointsApplied = requested;
    loyaltyDiscountMinor = requested * loyaltyCfg.pointValueMinor;
  }

  let giftCardCodeApplied: string | null = null;
  let giftCardBalanceMinor = 0;
  if (input.giftCardCode?.trim()) {
    const card = validateGiftCardForCheckout(input.giftCardCode, now);
    giftCardCodeApplied = card.code;
    giftCardBalanceMinor = card.currentBalanceMinor;
  }

  const totals = calculateAuthoritativeTotals({
    lines: resolved.map((l) => ({
      variantId: l.variantId,
      unitPriceMinor: l.unitPriceMinor,
      quantity: l.quantity,
    })),
    shippingZone: zone,
    tax,
    coupon: couponRow,
    couponEligibleSubtotalMinor,
    loyaltyDiscountMinor,
    giftCardBalanceMinor,
    now,
  });

  // Cap redeemed points if subtotal after coupon was smaller than requested loyalty value
  if (loyaltyPointsApplied > 0 && totals.loyaltyDiscountMinor < loyaltyDiscountMinor) {
    const loyaltyCfg = getLoyaltyConfig();
    loyaltyPointsApplied = Math.floor(totals.loyaltyDiscountMinor / loyaltyCfg.pointValueMinor);
  }

  return {
    totals,
    resolvedShippingZone: {
      id: zone.id,
      code: zone.code,
      name: zone.name,
      rateMinor: zone.rateMinor,
      estimatedDays: zone.estimatedDays,
      methodType: zone.methodType,
    },
    couponCodeApplied: totals.couponCodeApplied,
    giftCardCodeApplied: totals.giftCardMinor > 0 ? giftCardCodeApplied : null,
    loyaltyPointsApplied,
  };
}

export class OrderError extends Error {
  status: number;
  details?: Record<string, unknown>;
  constructor(message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const ORDER_NUMBER_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function randomOrderSuffix(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ORDER_NUMBER_ALPHABET[bytes[i] % ORDER_NUMBER_ALPHABET.length];
  }
  return out;
}

export function generateOrderNumber(
  now = new Date(),
  suffixGenerator: () => string = randomOrderSuffix,
): string {
  const ymd = getDhakaDayCompact(now);
  return `D4-${ymd}-${suffixGenerator()}`;
}

export function normalizePaymentReference(raw: string | null | undefined): string | null {
  const cleaned = raw?.trim().replace(/\s+/g, "").toUpperCase() ?? "";
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizeSenderLast4(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const digits = toAsciiDigits(raw).replace(/\D/g, "");
  if (digits.length === 0) return null;
  if (digits.length !== 4) {
    throw new OrderError("Enter the last 4 digits of the sending mobile number.", 400);
  }
  return digits;
}

export function hashOrderAccessKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

export function getActiveShippingZones() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(shippingZones)
    .where(eq(shippingZones.isActive, true))
    .all()
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getTaxConfig() {
  ensureSeededOnce();
  const db = getDb();
  const row = db.select().from(taxSettings).where(eq(taxSettings.id, "default")).get();
  return (
    row ?? {
      id: "default",
      enabled: false,
      mode: "inclusive" as const,
      rateBps: 0,
      applyToShipping: false,
      label: "VAT",
      updatedAt: new Date().toISOString(),
    }
  );
}

export function getEnabledPaymentMethods() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(paymentMethods)
    .where(eq(paymentMethods.isEnabled, true))
    .all()
    .filter((pm) => isManualPaymentMethodReady(pm))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Authoritative, transactional, concurrency-safe, idempotent order placement.
 * Ignores any browser-supplied prices, shipping fees, tax, or grand totals.
 */
export function placeOrder(input: PlaceOrderInput) {
  ensureSeededOnce();
  if (!input.items || input.items.length === 0) {
    throw new OrderError("Your bag is empty.", 400);
  }

  const sqlite = getSqlite();
  const db = getDb();

  // Task 3.1: Validate & normalize Bangladesh mobile number on the server
  const normalizedCustomerPhone = normalizeBangladeshPhone(input.customerPhone);
  if (!normalizedCustomerPhone) {
    throw new OrderError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).", 400);
  }
  const normalizedShipPhone = input.shippingAddress.phone?.trim()
    ? normalizeBangladeshPhone(input.shippingAddress.phone)
    : normalizedCustomerPhone;
  if (!normalizedShipPhone) {
    throw new OrderError(
      "Enter a valid 11-digit Bangladesh delivery phone number (01XXXXXXXXX).",
      400,
    );
  }

  // Task 3.3: Email is optional unless paying via SSLCommerz (which requires cus_email)
  const normalizedEmail = (input.customerEmail ?? "").trim().toLowerCase();
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new OrderError("Enter a valid email address or leave it blank.", 400);
  }
  if (input.paymentMethodCode === "sslcommerz" && !normalizedEmail) {
    throw new OrderError("Please enter your email address to pay online with SSLCommerz.", 400);
  }

  const normalizedSenderLast4 = normalizeSenderLast4(input.paymentSenderLast4);
  const normalizedShippingAddress: ShippingAddressInput = {
    ...input.shippingAddress,
    recipientName: input.shippingAddress.recipientName.trim() || input.customerName.trim(),
    phone: normalizedShipPhone,
    division: input.shippingAddress.division.trim(),
    district: input.shippingAddress.district.trim(),
    area: input.shippingAddress.area.trim(),
    streetAddress: input.shippingAddress.streetAddress.trim(),
    postalCode: input.shippingAddress.postalCode?.trim() || undefined,
  };

  const tx = sqlite.transaction(() => {
    // 1. Idempotency check (safe retry)
    if (input.idempotencyKey) {
      const existing = db
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .get();
      if (existing) {
        return {
          order: getOrderDetailById(existing.id)!,
          deduplicated: true,
          accessKey: null as string | null,
        };
      }
    }

    // 2. Load authoritative shipping zone (derived from district/area/pickup mode) & tax settings
    const deliveryMode =
      input.deliveryMode ??
      (input.shippingZoneId === "zone_store_pickup" ? "pickup" : "delivery");
    const zone = resolveAuthoritativeShippingZone({
      shippingZoneId: input.shippingZoneId,
      deliveryMode,
      district: normalizedShippingAddress.district,
      area: normalizedShippingAddress.area,
    });

    const tax = getTaxConfig();

    // 3. Validate payment method
    const pmRow = db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.code, input.paymentMethodCode))
      .get();
    if (!pmRow || !pmRow.isEnabled || !isManualPaymentMethodReady(pmRow)) {
      throw new OrderError("Selected payment method is unavailable.", 400);
    }

    // Task 3.7: Enforce blocked phone list and open COD order limit for COD orders
    if (pmRow.code === "cod") {
      if (isPhoneBlocked(normalizedCustomerPhone) || isPhoneBlocked(normalizedShipPhone)) {
        throw new OrderError(getCodBlockedMessage(), 403);
      }
      const settings = getStoreSettingsMap();
      const maxOpenCod = Math.max(1, Number(settings.cod_max_open_orders || 3) || 3);
      const history = getPhoneOrderHistory(normalizedCustomerPhone);
      if (history.openCod >= maxOpenCod) {
        throw new OrderError(getCodOpenLimitMessage(maxOpenCod), 429);
      }
    }

    const normalizedRef = normalizePaymentReference(input.paymentReference);
    if (normalizedRef) {
      const existingRef = db
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.paymentMethodCode, pmRow.code),
            eq(orders.paymentReference, normalizedRef),
          ),
        )
        .get();
      if (existingRef) {
        throw new OrderError("This TrxID was already used.", 409);
      }
    }

    // Validate manual payment references before deducting stock
    const paymentInit = resolvePaymentInitiation({
      methodCode: input.paymentMethodCode,
      paymentReference: normalizedRef,
    });

    // 4. Resolve authoritative product/variant prices from DB (merge duplicate variant IDs)
    const qtyByVariant = new Map<string, number>();
    for (const line of input.items) {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
        throw new OrderError("Invalid item quantity.", 400);
      }
      qtyByVariant.set(line.variantId, (qtyByVariant.get(line.variantId) ?? 0) + line.quantity);
    }

    const now = new Date();
    const nowIso = now.toISOString();

    const resolvedLines: {
      productId: string;
      categoryId: string;
      variantId: string;
      productName: string;
      sku: string;
      size: string;
      color: string;
      image: string | null;
      unitPriceMinor: number;
      quantity: number;
    }[] = [];

    for (const [variantId, quantity] of qtyByVariant.entries()) {
      const variant = db
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
        .get();
      if (!variant || !variant.isActive) {
        throw new OrderError("One of the selected items is no longer available.", 404);
      }
      const product = db
        .select()
        .from(products)
        .where(eq(products.id, variant.productId))
        .get();
      if (!product || product.status !== "published") {
        throw new OrderError("One of the selected products is no longer published.", 404);
      }
      const unitPriceMinor = getEffectiveVariantPriceMinor(product, variant.priceMinor, now);
      resolvedLines.push({
        productId: product.id,
        categoryId: product.categoryId,
        variantId: variant.id,
        productName: product.name,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        image: product.frontImage,
        unitPriceMinor,
        quantity,
      });
    }

    // 5. Optional coupon, loyalty, and gift card resolution
    let couponRow: typeof coupons.$inferSelect | null = null;
    let couponEligibleSubtotalMinor: number | undefined;
    if (input.couponCode?.trim()) {
      const couponCheck = resolveCouponForCheckout({
        code: input.couponCode,
        lines: resolvedLines.map((l) => ({
          productId: l.productId,
          categoryId: l.categoryId,
          lineTotalMinor: l.unitPriceMinor * l.quantity,
        })),
        customerEmail: normalizedEmail || null,
        userId: input.userId,
        now,
      });
      couponRow = couponCheck.coupon;
      couponEligibleSubtotalMinor = couponCheck.eligibleSubtotalMinor;
    }

    let loyaltyPointsRedeemed = 0;
    let requestedLoyaltyMinor = 0;
    const loyaltyCfg = getLoyaltyConfig();
    if (input.loyaltyPointsToRedeem && input.loyaltyPointsToRedeem > 0) {
      if (!input.userId) {
        throw new OrderError("Sign in to redeem loyalty points.", 401);
      }
      if (!loyaltyCfg.enabled) {
        throw new OrderError("Loyalty points are currently disabled.", 400);
      }
      const bal = getUserLoyaltyBalance(input.userId);
      const pts = Math.trunc(input.loyaltyPointsToRedeem);
      if (pts > bal.balance) {
        throw new OrderError(`Insufficient loyalty points (${bal.balance} available).`, 400);
      }
      loyaltyPointsRedeemed = pts;
      requestedLoyaltyMinor = pts * loyaltyCfg.pointValueMinor;
    }

    let giftCardRow: ReturnType<typeof validateGiftCardForCheckout> | null = null;
    if (input.giftCardCode?.trim()) {
      giftCardRow = validateGiftCardForCheckout(input.giftCardCode, now);
    }

    // 6. Compute authoritative totals on server
    const totals = calculateAuthoritativeTotals({
      lines: resolvedLines.map((l) => ({
        variantId: l.variantId,
        unitPriceMinor: l.unitPriceMinor,
        quantity: l.quantity,
      })),
      shippingZone: zone,
      tax,
      coupon: couponRow,
      couponEligibleSubtotalMinor,
      loyaltyDiscountMinor: requestedLoyaltyMinor,
      giftCardBalanceMinor: giftCardRow?.currentBalanceMinor ?? 0,
      now,
    });

    if (loyaltyPointsRedeemed > 0 && totals.loyaltyDiscountMinor < requestedLoyaltyMinor) {
      loyaltyPointsRedeemed = Math.floor(
        totals.loyaltyDiscountMinor / loyaltyCfg.pointValueMinor,
      );
    }

    // Task 2.5: Confirm shopper saw the exact current server total before placing
    if (
      input.expectedTotalMinor !== undefined &&
      input.expectedTotalMinor !== null &&
      totals.totalMinor !== input.expectedTotalMinor
    ) {
      throw new OrderError(
        `Your order total changed to ${formatMoneyMinor(totals.totalMinor)}. Please review and confirm.`,
        409,
        {
          code: "TOTAL_MISMATCH",
          updatedTotalMinor: totals.totalMinor,
          totals,
        },
      );
    }

    // 7. Create Order with collision-safe 6-char order number (up to 5 retries) & deduct inventory atomically
    const orderId = crypto.randomUUID();
    let orderNumber = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateOrderNumber(now, input.orderNumberSuffixGenerator);
      const clash = db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.orderNumber, candidate))
        .get();
      if (!clash) {
        orderNumber = candidate;
        break;
      }
    }
    if (!orderNumber) {
      throw new OrderError("Could not allocate a unique order number. Please try again.", 503);
    }
    const lowStockAlerts: {
      sku: string;
      productName: string;
      size: string;
      stockQuantity: number;
      lowStockThreshold: number;
    }[] = [];

    for (const line of resolvedLines) {
      const deducted = deductVariantStockWithinTx(db, {
        variantId: line.variantId,
        quantity: line.quantity,
        reason: "order_deduction",
        referenceId: orderId,
        actorUserId: input.actorUserId ?? input.userId ?? null,
        reservationSessionKey: input.reservationSessionKey ?? null,
        note: `Order ${orderNumber}`,
      });
      if (deducted.lowStockTriggered) {
        lowStockAlerts.push({
          sku: deducted.sku,
          productName: line.productName,
          size: line.size,
          stockQuantity: deducted.balanceAfter,
          lowStockThreshold: deducted.lowStockThreshold,
        });
      }
    }

    // If gift card covered the entire balance, mark order paid automatically
    const coveredByGiftCard = totals.giftCardMinor > 0 && totals.totalMinor === 0;
    const codRequiresConfirm =
      pmRow.code === "cod" &&
      !coveredByGiftCard &&
      shouldRequireCodConfirmation({
        phone: normalizedCustomerPhone,
        totalMinor: totals.totalMinor,
      });
    const initialStatus: OrderStatus = coveredByGiftCard
      ? "processing"
      : pmRow.code === "cod"
        ? codRequiresConfirm
          ? "on_hold"
          : "processing"
        : paymentInit.initialOrderStatus;

    // Task 3.9: Long random private confirmation key (only SHA-256 hash is persisted)
    const rawAccessKey = crypto.randomBytes(24).toString("hex");
    const accessKeyHash = hashOrderAccessKey(rawAccessKey);

    // Task 2.2: Compute pending loyalty points — awarded ONLY after delivery & payment
    const pendingEarnedPoints =
      input.userId && loyaltyCfg.enabled && totals.subtotalMinor > 0
        ? Math.floor(
            Math.max(0, totals.subtotalMinor - totals.discountMinor - totals.loyaltyDiscountMinor) /
              (loyaltyCfg.earnBdtPerPoint * 100),
          )
        : 0;

    db.insert(orders)
      .values({
        id: orderId,
        orderNumber,
        idempotencyKey: input.idempotencyKey ?? null,
        userId: input.userId ?? null,
        customerEmail: normalizedEmail,
        customerName: input.customerName.trim(),
        customerPhone: normalizedCustomerPhone,
        status: initialStatus,
        paymentStatus: coveredByGiftCard ? "paid" : paymentInit.initialPaymentStatus,
        fulfillmentStatus: "unfulfilled",
        paymentMethodCode: pmRow.code,
        paymentMethodName: pmRow.name,
        paymentReference: normalizedRef,
        paymentSenderLast4: normalizedSenderLast4,
        accessKeyHash,
        codConfirmedAt: pmRow.code === "cod" && !codRequiresConfirm ? nowIso : null,
        codConfirmedBy: pmRow.code === "cod" && !codRequiresConfirm ? "auto" : null,
        codOtpHash: null,
        codOtpExpiresAt: null,
        needsRefundReview: false,
        shippingZoneId: zone.id,
        shippingMethodName: zone.name,
        shippingAddressJson: JSON.stringify(normalizedShippingAddress),
        currency: "BDT",
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        shippingMinor: totals.shippingMinor,
        taxMinor: totals.taxMinor,
        giftCardCode: totals.giftCardMinor > 0 && giftCardRow ? giftCardRow.code : null,
        giftCardMinor: totals.giftCardMinor,
        giftCardRefundedMinor: 0,
        loyaltyPointsRedeemed,
        loyaltyDiscountMinor: totals.loyaltyDiscountMinor,
        loyaltyPointsPending: pendingEarnedPoints,
        loyaltyPointsAwardedAt: null,
        benefitsReversedAt: null,
        deliveredAt: null,
        exchangeOfOrderId: null,
        refundedMinor: 0,
        totalMinor: totals.totalMinor,
        couponCode: totals.couponCodeApplied,
        customerNote: input.customerNote?.trim() || null,
        termsAcceptedAt: nowIso,
        restockedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .run();

    // Deduct gift card balance atomically
    if (giftCardRow && totals.giftCardMinor > 0) {
      deductGiftCardWithinTx(db, {
        giftCardId: giftCardRow.id,
        orderId,
        amountMinor: totals.giftCardMinor,
        orderNumber,
      });
    }

    // Deduct redeemed loyalty points (earned points wait until delivered & paid)
    if (input.userId && loyaltyPointsRedeemed > 0) {
      applyLoyaltyDeltaWithinTx(db, {
        userId: input.userId,
        orderId,
        pointsDelta: -loyaltyPointsRedeemed,
        reason: `Redeemed on order ${orderNumber}`,
      });
    }

    // 8. Save immutable line item snapshots
    for (const line of resolvedLines) {
      db.insert(orderItems)
        .values({
          id: crypto.randomUUID(),
          orderId,
          productId: line.productId,
          variantId: line.variantId,
          productNameSnapshot: line.productName,
          skuSnapshot: line.sku,
          sizeSnapshot: line.size,
          colorSnapshot: line.color,
          imageSnapshot: line.image,
          unitPriceMinor: line.unitPriceMinor,
          quantity: line.quantity,
          lineTotalMinor: line.unitPriceMinor * line.quantity,
        })
        .run();
    }

    // 9. Record initial payment attempt & order event
    db.insert(paymentAttempts)
      .values({
        id: crypto.randomUUID(),
        orderId,
        provider: pmRow.code,
        providerEventId: null,
        idempotencyKey: input.idempotencyKey ?? null,
        amountMinor: totals.totalMinor,
        status: coveredByGiftCard ? "succeeded" : paymentInit.attemptStatus,
        redactedPayloadJson: JSON.stringify({
          method: pmRow.code,
          hasReference: Boolean(input.paymentReference?.trim()),
          giftCardApplied: totals.giftCardMinor > 0,
        }),
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .run();

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId,
        type: "created",
        message: `Order ${orderNumber} placed via ${pmRow.name}.`,
        visibleToCustomer: true,
        actorUserId: input.actorUserId ?? input.userId ?? null,
        createdAt: nowIso,
      })
      .run();

    if (couponRow) {
      db.update(coupons)
        .set({
          usageCount: sql`${coupons.usageCount} + 1`,
          updatedAt: nowIso,
        })
        .where(eq(coupons.id, couponRow.id))
        .run();

      db.insert(couponRedemptions)
        .values({
          id: crypto.randomUUID(),
          couponId: couponRow.id,
          orderId,
          userId: input.userId ?? null,
          customerEmail: normalizedEmail,
          discountMinor: totals.discountMinor,
          createdAt: nowIso,
        })
        .run();
    }

    if (input.clearCartId) {
      db.delete(cartItems).where(eq(cartItems.cartId, input.clearCartId)).run();
      db.update(carts)
        .set({ couponCode: null, updatedAt: nowIso })
        .where(eq(carts.id, input.clearCartId))
        .run();
    }

    return {
      order: getOrderDetailById(orderId)!,
      deduplicated: false,
      accessKey: rawAccessKey,
      lowStockAlerts,
    };
  });

  const result = tx.immediate();

  if (!result.deduplicated) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
    const privateOrderUrl = result.accessKey
      ? `${siteUrl}/orders/${encodeURIComponent(result.order.orderNumber)}?key=${encodeURIComponent(result.accessKey)}`
      : `${siteUrl}/orders/track?order=${encodeURIComponent(result.order.orderNumber)}`;

    void sendOrderLifecycleNotification({
      eventKey: "order_placed",
      customerPhone: result.order.customerPhone,
      customerEmail: result.order.customerEmail,
      orderId: result.order.id,
      variables: {
        customerName: result.order.customerName,
        orderNumber: result.order.orderNumber,
        totalFormatted: formatTkMinor(result.order.totalMinor),
        paymentMethodName: result.order.paymentMethodName,
        paymentStatus: result.order.paymentStatus,
        trackUrl: privateOrderUrl,
      },
    });

    void dispatchOutboundWebhook("order.created", {
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      status: result.order.status,
      totalMinor: result.order.totalMinor,
      currency: result.order.currency,
    });

    if (result.lowStockAlerts && result.lowStockAlerts.length > 0) {
      const storeSettings = getStoreSettingsMap();
      const adminEmail = storeSettings.contact_email || "admin@drip4.store";
      for (const alert of result.lowStockAlerts) {
        void sendNotificationEvent({
          eventKey: "low_stock_alert",
          recipient: adminEmail,
          variables: {
            sku: alert.sku,
            productName: alert.productName,
            size: alert.size,
            stockQuantity: String(alert.stockQuantity),
            lowStockThreshold: String(alert.lowStockThreshold),
          },
          referenceType: "variant",
          referenceId: alert.sku,
        });
        void dispatchOutboundWebhook("inventory.low_stock", alert);
      }
    }
  }

  return {
    order: result.order,
    deduplicated: result.deduplicated,
    accessKey: result.accessKey,
  };
}

/**
 * Task 3.9: Looks up a full order confirmation by orderNumber + private key using constant-time
 * SHA-256 verification. Returns null on missing or wrong key so callers return HTTP 404.
 */
export function getOrderByNumberAndAccessKey(orderNumber: string, rawKey: string | null | undefined) {
  if (!orderNumber?.trim() || !rawKey?.trim()) return null;
  const db = getDb();
  const row = db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.trim().toUpperCase()))
    .get();
  if (!row || !row.accessKeyHash) return null;

  const candidateHash = hashOrderAccessKey(rawKey);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(row.accessKeyHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const detail = getOrderDetailById(row.id);
  if (!detail) return null;
  return {
    ...detail,
    events: detail.events.filter((e) => e.visibleToCustomer),
  };
}

/**
 * Task 4E / Layout 7: Allows a guest (with private key) or signed-in owner of an order
 * to self-cancel before packing (`unfulfilled`), restoring stock & reversing benefits cleanly.
 */
export function cancelOrderByShopper(params: {
  orderId: string;
  actorUserId?: string | null;
  reason?: string;
}) {
  const sqlite = getSqlite();
  const db = getDb();

  const updated = sqlite.transaction(() => {
    const existing = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!existing) throw new OrderError("Order not found.", 404);

    if (
      existing.status === "cancelled" ||
      existing.status === "failed" ||
      existing.status === "refunded"
    ) {
      throw new OrderError("This order is already cancelled.", 400);
    }

    if (existing.fulfillmentStatus !== "unfulfilled") {
      throw new OrderError(
        "This order is already being packed or shipped and can no longer be cancelled online. Please contact support.",
        400,
      );
    }

    const now = new Date().toISOString();
    if (!existing.restockedAt) {
      restoreOrderStockWithinTx(db, {
        orderId: existing.id,
        reason: "order_cancel_restock",
        actorUserId: params.actorUserId ?? null,
        note: `Self-cancelled by customer (${existing.orderNumber})`,
      });
    }
    reverseOrderBenefitsWithinTx(db, {
      orderId: existing.id,
      reason: "customer_cancelled",
      actorUserId: params.actorUserId ?? null,
    });

    db.update(orders)
      .set({
        status: "cancelled",
        fulfillmentStatus: "cancelled",
        restockedAt: existing.restockedAt ?? now,
        updatedAt: now,
      })
      .where(eq(orders.id, existing.id))
      .run();

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: existing.id,
        type: "status_change",
        message: `Cancelled by customer${params.reason?.trim() ? `: ${params.reason.trim()}` : ""}.`,
        visibleToCustomer: true,
        actorUserId: params.actorUserId ?? null,
        createdAt: now,
      })
      .run();

    return getOrderDetailById(existing.id)!;
  }).immediate();

  void sendOrderLifecycleNotification({
    eventKey: "order_cancelled",
    customerPhone: updated.customerPhone,
    customerEmail: updated.customerEmail,
    orderId: updated.id,
    variables: {
      customerName: updated.customerName,
      orderNumber: updated.orderNumber,
    },
  });

  return updated;
}

/**
 * Task 3.4: Manual bKash/Nagad/Bank verification queue (Approve or Reject).
 * Approving marks paid + processing and notifies buyer; rejecting cancels + restores stock + notifies buyer.
 */
export function verifyManualPaymentAdmin(params: {
  orderId: string;
  decision: "approve" | "reject";
  note?: string;
  actor: { id: string; email: string; role: string };
}) {
  const sqlite = getSqlite();
  const db = getDb();

  const result = sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!order) throw new OrderError("Order not found.", 404);
    if (order.paymentStatus === "paid" && params.decision === "approve") {
      return { order: getOrderDetailById(order.id)!, changed: false };
    }
    if (order.status === "cancelled" || order.status === "refunded") {
      throw new OrderError(`Cannot verify payment on a ${order.status} order.`, 400);
    }

    const now = new Date().toISOString();
    const noteText = params.note?.trim() || "";

    if (params.decision === "approve") {
      db.update(orders)
        .set({
          paymentStatus: "paid",
          status:
            order.status === "on_hold" || order.status === "pending_payment"
              ? "processing"
              : order.status,
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .run();

      maybeAwardOrderLoyaltyPointsWithinTx(db, order.id);

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: order.id,
          type: "payment_verified",
          message: `Manual payment approved${order.paymentReference ? ` (TrxID: ${order.paymentReference})` : ""}.${noteText ? ` ${noteText}` : ""}`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();

      recordAuditLog({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: "order.payment_approved",
        entityType: "order",
        entityId: order.id,
        summary: `Approved manual payment for ${order.orderNumber}`,
        metadata: { paymentReference: order.paymentReference, note: noteText },
      });
    } else {
      restoreOrderStockWithinTx(db, {
        orderId: order.id,
        reason: "order_failed_restock",
        actorUserId: params.actor.id,
        note: `Manual payment rejected for ${order.orderNumber}${noteText ? `: ${noteText}` : ""}`,
      });
      reverseOrderBenefitsWithinTx(db, {
        orderId: order.id,
        reason: "manual_payment_rejected",
        actorUserId: params.actor.id,
      });

      db.update(orders)
        .set({
          paymentStatus: "failed",
          status: "cancelled",
          fulfillmentStatus: "cancelled",
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: order.id,
          type: "payment_rejected",
          message: `Manual payment could not be matched and was rejected.${noteText ? ` ${noteText}` : ""}`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();

      recordAuditLog({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: "order.payment_rejected",
        entityType: "order",
        entityId: order.id,
        summary: `Rejected manual payment for ${order.orderNumber}`,
        metadata: { paymentReference: order.paymentReference, note: noteText },
      });
    }

    return { order: getOrderDetailById(order.id)!, changed: true };
  }).immediate();

  if (result.changed) {
    const settings = getStoreSettingsMap();
    const supportPhone = settings.support_phone?.trim() || settings.contact_email?.trim() || "DRIP 4 support";
    if (params.decision === "approve") {
      void sendOrderLifecycleNotification({
        eventKey: "payment_confirmed",
        customerPhone: result.order.customerPhone,
        customerEmail: result.order.customerEmail,
        orderId: result.order.id,
        variables: {
          customerName: result.order.customerName,
          orderNumber: result.order.orderNumber,
          totalFormatted: formatTkMinor(result.order.totalMinor),
        },
      });
    } else {
      void sendOrderLifecycleNotification({
        eventKey: "payment_rejected",
        customerPhone: result.order.customerPhone,
        customerEmail: result.order.customerEmail,
        orderId: result.order.id,
        variables: {
          customerName: result.order.customerName,
          orderNumber: result.order.orderNumber,
          supportPhone,
        },
      });
    }
  }

  return result.order;
}

export function getOrderDetailById(orderId: string) {
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!order) return null;
  const items = db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).all();
  const events = db
    .select()
    .from(orderEvents)
    .where(eq(orderEvents.orderId, orderId))
    .orderBy(desc(orderEvents.createdAt))
    .all();
  const orderShipments = db
    .select()
    .from(shipments)
    .where(eq(shipments.orderId, orderId))
    .orderBy(desc(shipments.createdAt))
    .all();
  const orderRefunds = db
    .select()
    .from(refunds)
    .where(eq(refunds.orderId, orderId))
    .orderBy(desc(refunds.createdAt))
    .all();

  let shippingAddress: ShippingAddressInput | null = null;
  try {
    shippingAddress = JSON.parse(order.shippingAddressJson) as ShippingAddressInput;
  } catch {
    shippingAddress = null;
  }

  return {
    ...order,
    shippingAddress,
    items,
    events,
    shipments: orderShipments,
    refunds: orderRefunds,
  };
}

/**
 * Strict customer isolation: returns order ONLY if owned by `userId`.
 */
export function getCustomerOrderById(orderId: string, userId: string) {
  const detail = getOrderDetailById(orderId);
  if (!detail || detail.userId !== userId) return null;
  return {
    ...detail,
    events: detail.events.filter((e) => e.visibleToCustomer),
  };
}

export function listCustomerOrders(userId: string) {
  const db = getDb();
  const rows = db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .all();
  return rows.map((o) => {
    const items = db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).all();
    return { ...o, items };
  });
}

export function trackOrderByNumberAndPhone(orderNumber: string, phoneOrEmail: string) {
  const db = getDb();
  const order = db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber.trim().toUpperCase()))
    .get();
  if (!order) return null;

  const query = phoneOrEmail.trim().toLowerCase();
  const savedPhone = normalizeBangladeshPhone(order.customerPhone);
  const queryPhone = normalizeBangladeshPhone(phoneOrEmail);
  const matchesEmail =
    Boolean(order.customerEmail.trim()) && order.customerEmail.trim().toLowerCase() === query;
  const matchesPhone = Boolean(savedPhone && queryPhone && savedPhone === queryPhone);

  if (!matchesEmail && !matchesPhone) return null;

  const detail = getOrderDetailById(order.id);
  if (!detail) return null;

  // Return minimized guest tracking data only (no full street address, email, or raw phone)
  return {
    orderNumber: detail.orderNumber,
    status: detail.status,
    paymentStatus: detail.paymentStatus,
    fulfillmentStatus: detail.fulfillmentStatus,
    paymentMethodName: detail.paymentMethodName,
    shippingMethodName: detail.shippingMethodName,
    totalMinor: detail.totalMinor,
    createdAt: detail.createdAt,
    maskedCustomerName: maskName(detail.customerName),
    maskedCustomerPhone: maskPhone(detail.customerPhone),
    items: detail.items.map((item) => ({
      id: item.id,
      productNameSnapshot: item.productNameSnapshot,
      sizeSnapshot: item.sizeSnapshot,
      quantity: item.quantity,
      lineTotalMinor: item.lineTotalMinor,
    })),
    shipments: detail.shipments.map((s) => ({
      id: s.id,
      courierName: s.courierName,
      trackingNumber: s.trackingNumber,
      trackingUrl: s.trackingUrl,
      status: s.status,
      dispatchedAt: s.dispatchedAt,
      deliveredAt: s.deliveredAt,
    })),
    events: detail.events
      .filter((e) => e.visibleToCustomer)
      .map((e) => ({
        id: e.id,
        type: e.type,
        message: e.message,
        createdAt: e.createdAt,
      })),
  };
}

export function updateOrderAdmin(params: {
  orderId: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  fulfillmentStatus?: FulfillmentStatus;
  restockOnCancelOrRefund?: boolean;
  fromReturnRequest?: boolean;
  note?: string;
  noteVisibleToCustomer?: boolean;
  shipment?: {
    courierName: string;
    trackingNumber: string;
    trackingUrl?: string;
    note?: string;
  };
  actor: { id: string; email: string; role: string };
}) {
  const sqlite = getSqlite();
  const db = getDb();

  const updated = sqlite.transaction(() => {
    const existing = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!existing) {
      throw new OrderError("Order not found.", 404);
    }

    const now = new Date().toISOString();
    const nextStatus = params.status ?? existing.status;
    const nextPayment = params.paymentStatus ?? existing.paymentStatus;
    let nextFulfillment = params.fulfillmentStatus ?? existing.fulfillmentStatus;

    if (params.shipment && !params.fulfillmentStatus) {
      nextFulfillment = "shipped";
    }
    if (nextStatus === "cancelled" && !params.fulfillmentStatus) {
      nextFulfillment = "cancelled";
    }
    if (
      (existing.status === "cancelled" || existing.status === "failed") &&
      nextStatus === "processing" &&
      !params.fulfillmentStatus
    ) {
      nextFulfillment = "unfulfilled";
    }

    // Task 2.6: Strict order state machine validation
    const transition = validateOrderTransition({
      current: {
        status: existing.status,
        paymentStatus: existing.paymentStatus,
        fulfillmentStatus: existing.fulfillmentStatus,
      },
      next: {
        status: nextStatus,
        paymentStatus: nextPayment,
        fulfillmentStatus: nextFulfillment,
      },
      actorRole: params.actor.role,
      fromReturnRequest: params.fromReturnRequest,
    });

    if (!transition.ok) {
      throw new OrderError(transition.reason || "Order status transition is not allowed.", 400);
    }

    let restockedAt = existing.restockedAt;
    let deliveredAt = existing.deliveredAt;
    let didRestock = false;

    // Task 2.6: Re-opening a cancelled/failed order MUST re-deduct stock atomically
    if (transition.isReopen) {
      if (existing.restockedAt) {
        const items = db
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existing.id))
          .all();
        for (const item of items) {
          if (!item.variantId) continue;
          deductVariantStockWithinTx(db, {
            variantId: item.variantId,
            quantity: item.quantity,
            reason: "order_reopen_deduction",
            referenceId: existing.id,
            actorUserId: params.actor.id,
            note: `Re-opened order ${existing.orderNumber}`,
          });
        }
        restockedAt = null;
      }
    }

    // Idempotent stock restoration + benefit reversal on cancel, failed, or full refund
    const isCancelOrFailOrRefund =
      nextStatus === "cancelled" ||
      nextStatus === "failed" ||
      nextStatus === "refunded" ||
      nextPayment === "refunded";

    if ((params.restockOnCancelOrRefund ?? true) && isCancelOrFailOrRefund && !restockedAt) {
      const reason =
        nextStatus === "refunded" || nextPayment === "refunded"
          ? "order_refund_restock"
          : nextStatus === "failed"
            ? "order_failed_restock"
            : "order_cancel_restock";
      didRestock = restoreOrderStockWithinTx(db, {
        orderId: existing.id,
        reason,
        actorUserId: params.actor.id,
        note: `Restocked from order ${existing.orderNumber} (${nextStatus})`,
      });
      if (didRestock) restockedAt = now;
    }

    if (isCancelOrFailOrRefund) {
      reverseOrderBenefitsWithinTx(db, {
        orderId: existing.id,
        reason: nextStatus,
        actorUserId: params.actor.id,
      });
    }

    if (
      !deliveredAt &&
      (nextFulfillment === "delivered" || nextStatus === "completed")
    ) {
      deliveredAt = now;
    }

    db.update(orders)
      .set({
        status: nextStatus,
        paymentStatus: nextPayment,
        fulfillmentStatus: nextFulfillment,
        restockedAt,
        deliveredAt,
        updatedAt: now,
      })
      .where(eq(orders.id, existing.id))
      .run();

    // Task 2.2: Grant pending loyalty points once delivered and paid
    maybeAwardOrderLoyaltyPointsWithinTx(db, existing.id);

    if (nextStatus !== existing.status) {
      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          type: "status_change",
          message: `Order status changed from ${existing.status} to ${nextStatus}.`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();
    }

    if (nextPayment !== existing.paymentStatus) {
      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          type: "payment_change",
          message: `Payment status updated to ${nextPayment}.`,
          visibleToCustomer: nextPayment === "paid" || nextPayment === "refunded",
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();
    }

    if (nextFulfillment !== existing.fulfillmentStatus) {
      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          type: "fulfillment_change",
          message: `Fulfillment status updated to ${nextFulfillment}.`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();
    }

    if (params.note?.trim()) {
      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          type: params.noteVisibleToCustomer ? "note_customer" : "note_staff",
          message: params.note.trim(),
          visibleToCustomer: Boolean(params.noteVisibleToCustomer),
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();
    }

    if (params.shipment) {
      db.insert(shipments)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          courierName: params.shipment.courierName.trim(),
          trackingNumber: params.shipment.trackingNumber.trim(),
          trackingUrl: params.shipment.trackingUrl?.trim() || null,
          status: "dispatched",
          needsChecking: false,
          dispatchedAt: now,
          deliveredAt: null,
          note: params.shipment.note?.trim() || null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: existing.id,
          type: "shipment",
          message: `Dispatched via ${params.shipment.courierName.trim()} (Tracking: ${params.shipment.trackingNumber.trim()}).`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();
    }

    recordAuditLog({
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: "order.updated",
      entityType: "order",
      entityId: existing.id,
      summary: `Updated order ${existing.orderNumber} (${nextStatus} / ${nextPayment} / ${nextFulfillment})`,
      metadata: {
        status: nextStatus,
        paymentStatus: nextPayment,
        fulfillmentStatus: nextFulfillment,
        restocked: didRestock,
        reopened: transition.isReopen,
      },
    });

    return {
      order: getOrderDetailById(existing.id)!,
      paymentBecamePaid: nextPayment === "paid" && existing.paymentStatus !== "paid",
      statusBecameConfirmed:
        (existing.status === "on_hold" || existing.status === "pending_payment") &&
        nextStatus === "processing",
      becameDelivered:
        nextFulfillment === "delivered" && existing.fulfillmentStatus !== "delivered",
      becameCancelled: nextStatus === "cancelled" && existing.status !== "cancelled",
      dispatchedShipment: params.shipment ?? null,
    };
  }).immediate();

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const trackUrl = `${siteUrl}/orders/track?order=${encodeURIComponent(updated.order.orderNumber)}`;

  if (updated.paymentBecamePaid) {
    void sendOrderLifecycleNotification({
      eventKey: "payment_confirmed",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        totalFormatted: formatTkMinor(updated.order.totalMinor),
      },
    });
  } else if (updated.statusBecameConfirmed) {
    void sendOrderLifecycleNotification({
      eventKey: "order_confirmed",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        totalFormatted: formatTkMinor(updated.order.totalMinor),
      },
    });
  }

  if (updated.dispatchedShipment) {
    const codDue =
      updated.order.paymentMethodCode === "cod" &&
      updated.order.paymentStatus !== "paid" &&
      updated.order.totalMinor > 0;
    void sendOrderLifecycleNotification({
      eventKey: "order_shipped",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        courierName: updated.dispatchedShipment.courierName,
        trackingNumber: updated.dispatchedShipment.trackingNumber,
        codInstruction: codDue
          ? ` Please keep ${formatTkMinor(updated.order.totalMinor)} ready.`
          : "",
        trackUrl,
      },
    });
  }

  if (updated.becameDelivered) {
    void sendOrderLifecycleNotification({
      eventKey: "order_delivered",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        trackUrl,
      },
    });
  }

  if (updated.becameCancelled) {
    void sendOrderLifecycleNotification({
      eventKey: "order_cancelled",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
      },
    });
  }
  void dispatchOutboundWebhook("order.updated", {
    orderId: updated.order.id,
    orderNumber: updated.order.orderNumber,
    status: updated.order.status,
    paymentStatus: updated.order.paymentStatus,
    fulfillmentStatus: updated.order.fulfillmentStatus,
  });

  return updated.order;
}

/**
 * Task 2.7: Automatically cancels unpaid online checkout orders older than
 * `unpaid_order_expiry_minutes` (default 30), restoring stock and reversing benefits.
 */
export function cancelExpiredUnpaidOrders(options?: {
  now?: Date;
  expiryMinutesOverride?: number;
}): { cancelledOrderIds: string[] } {
  const settings = getStoreSettingsMap();
  const expiryMinutes = Math.max(
    1,
    options?.expiryMinutesOverride ??
      (Number(settings.unpaid_order_expiry_minutes || 30) || 30),
  );
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - expiryMinutes * 60 * 1000).toISOString();

  const sqlite = getSqlite();
  const db = getDb();

  const expiredRows = db
    .select({ id: orders.id, orderNumber: orders.orderNumber })
    .from(orders)
    .where(
      and(
        eq(orders.status, "pending_payment"),
        eq(orders.paymentStatus, "unpaid"),
        lte(orders.createdAt, cutoffIso),
      ),
    )
    .all();

  const cancelledOrderIds: string[] = [];

  for (const row of expiredRows) {
    sqlite.transaction(() => {
      const current = db.select().from(orders).where(eq(orders.id, row.id)).get();
      if (!current || current.status !== "pending_payment" || current.paymentStatus !== "unpaid") {
        return;
      }

      restoreOrderStockWithinTx(db, {
        orderId: current.id,
        reason: "order_expired_restock",
        actorUserId: null,
        note: `Unpaid online order ${current.orderNumber} expired after ${expiryMinutes} minutes`,
      });
      reverseOrderBenefitsWithinTx(db, {
        orderId: current.id,
        reason: "expired_unpaid",
        actorUserId: null,
      });

      db.update(orders)
        .set({
          status: "cancelled",
          fulfillmentStatus: "cancelled",
          updatedAt: nowIso,
        })
        .where(eq(orders.id, current.id))
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: current.id,
          type: "status_change",
          message: `Order cancelled automatically because online payment was not completed within ${expiryMinutes} minutes.`,
          visibleToCustomer: true,
          actorUserId: null,
          createdAt: nowIso,
        })
        .run();

      cancelledOrderIds.push(current.id);
    }).immediate();
  }

  return { cancelledOrderIds };
}
