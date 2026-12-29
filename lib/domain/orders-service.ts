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
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { resolvePaymentInitiation } from "@/lib/adapters/payments";
import { recordAuditLog } from "./audit";
import { ensureSeededOnce, getStoreSettingsMap } from "./catalog-service";
import { getDhakaDayCompact } from "./dates";
import { dispatchOutboundWebhook } from "./integrations-service";
import { deductVariantStockWithinTx } from "./inventory";
import { formatMoneyMinor } from "./money";
import {
  maybeAwardOrderLoyaltyPointsWithinTx,
  restoreOrderStockWithinTx,
  reverseOrderBenefitsWithinTx,
} from "./order-benefits";
import { validateOrderTransition } from "./order-state";
import { maskName, maskPhone, normalizeBangladeshPhone } from "./phone";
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
  customerEmail: string;
  customerPhone: string;
  shippingAddress: ShippingAddressInput;
  shippingZoneId: string;
  paymentMethodCode: string;
  paymentReference?: string | null;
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
  shippingZoneId: string;
  couponCode?: string | null;
  giftCardCode?: string | null;
  loyaltyPointsToRedeem?: number | null;
  customerEmail?: string | null;
  userId?: string | null;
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
  const zone = db
    .select()
    .from(shippingZones)
    .where(eq(shippingZones.id, input.shippingZoneId))
    .get();
  if (!zone || !zone.isActive) {
    throw new OrderError("Selected shipping method is unavailable.", 400);
  }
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

  const tx = sqlite.transaction(() => {
    // 1. Idempotency check (safe retry)
    if (input.idempotencyKey) {
      const existing = db
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .get();
      if (existing) {
        return { order: getOrderDetailById(existing.id)!, deduplicated: true };
      }
    }

    // 2. Load authoritative shipping zone & tax settings
    const zone = db
      .select()
      .from(shippingZones)
      .where(eq(shippingZones.id, input.shippingZoneId))
      .get();
    if (!zone || !zone.isActive) {
      throw new OrderError("Selected shipping method is unavailable.", 400);
    }

    const tax = getTaxConfig();

    // 3. Validate payment method
    const pmRow = db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.code, input.paymentMethodCode))
      .get();
    if (!pmRow || !pmRow.isEnabled) {
      throw new OrderError("Selected payment method is unavailable.", 400);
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
        customerEmail: input.customerEmail,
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
        customerEmail: input.customerEmail.trim().toLowerCase(),
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone.trim(),
        status: coveredByGiftCard ? "processing" : paymentInit.initialOrderStatus,
        paymentStatus: coveredByGiftCard ? "paid" : paymentInit.initialPaymentStatus,
        fulfillmentStatus: "unfulfilled",
        paymentMethodCode: pmRow.code,
        paymentMethodName: pmRow.name,
        paymentReference: normalizedRef,
        shippingZoneId: zone.id,
        shippingMethodName: zone.name,
        shippingAddressJson: JSON.stringify(input.shippingAddress),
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
          customerEmail: input.customerEmail.trim().toLowerCase(),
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

    return { order: getOrderDetailById(orderId)!, deduplicated: false, lowStockAlerts };
  });

  const result = tx.immediate();

  if (!result.deduplicated) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    void sendNotificationEvent({
      eventKey: "order_placed",
      recipient: result.order.customerEmail,
      variables: {
        customerName: result.order.customerName,
        orderNumber: result.order.orderNumber,
        totalFormatted: formatMoneyMinor(result.order.totalMinor),
        paymentMethodName: result.order.paymentMethodName,
        paymentStatus: result.order.paymentStatus,
        trackUrl: `${siteUrl}/orders/track?order=${encodeURIComponent(result.order.orderNumber)}`,
      },
      referenceType: "order",
      referenceId: result.order.id,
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

  return { order: result.order, deduplicated: result.deduplicated };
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
      dispatchedShipment: params.shipment ?? null,
    };
  }).immediate();

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (updated.paymentBecamePaid) {
    void sendNotificationEvent({
      eventKey: "payment_confirmed",
      recipient: updated.order.customerEmail,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        totalFormatted: formatMoneyMinor(updated.order.totalMinor),
      },
      referenceType: "order",
      referenceId: updated.order.id,
    });
  }
  if (updated.dispatchedShipment) {
    void sendNotificationEvent({
      eventKey: "order_shipped",
      recipient: updated.order.customerEmail,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        courierName: updated.dispatchedShipment.courierName,
        trackingNumber: updated.dispatchedShipment.trackingNumber,
        trackUrl: `${siteUrl}/orders/track?order=${encodeURIComponent(updated.order.orderNumber)}`,
      },
      referenceType: "order",
      referenceId: updated.order.id,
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
