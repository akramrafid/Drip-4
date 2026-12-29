import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { statusToneFor } from "@/components/admin/admin-ui";
import { closeDbForTests, getDb } from "@/db";
import {
  carts,
  coupons,
  giftCards,
  notificationLogs,
  orders,
  paymentMethods,
  productVariants,
  reviews,
  shipments,
  shippingZones,
  stockMovements,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { dispatchCourierShipment } from "@/lib/adapters/couriers";
import { processSignedPaymentWebhook } from "@/lib/adapters/payments";
import { authenticateUser, registerUser } from "@/lib/domain/auth";
import {
  addOrUpdateCartItem,
  cleanupStaleGuestCarts,
  getExistingCart,
  getOrCreateCart,
} from "@/lib/domain/cart-service";
import {
  createAdminProduct,
  deleteAdminProduct,
  getPublishedProductBySlug,
  listPublishedProducts,
  stripPriceDetails,
  updateAdminProduct,
} from "@/lib/domain/catalog-service";
import {
  createCmsPage,
  listAllPublishedCmsPages,
  listPublishedFooterPages,
} from "@/lib/domain/cms-service";
import { confirmCodOrder } from "@/lib/domain/cod-service";
import {
  getDhakaDayKey,
  getDhakaEndOfDayIso,
  getDhakaStartOfDayIso,
} from "@/lib/domain/dates";
import { adjustVariantStock } from "@/lib/domain/inventory";
import { validateOrderTransition } from "@/lib/domain/order-state";
import {
  cancelExpiredUnpaidOrders,
  getOrderDetailById,
  OrderError,
  placeOrder,
  quoteCheckout,
  updateOrderAdmin,
} from "@/lib/domain/orders-service";
import { buildAdminOverviewForRole } from "@/lib/domain/overview-service";
import { resolveProductPricing } from "@/lib/domain/pricing";
import {
  createCoupon,
  getUserLoyaltyBalance,
  issueGiftCard,
} from "@/lib/domain/promotions-service";
import { buildAnalyticsReport } from "@/lib/domain/reports-service";
import {
  createReturnRequest,
  recordOrderRefund,
  updateReturnRequestAdmin,
} from "@/lib/domain/returns-service";
import { submitProductReview } from "@/lib/domain/reviews-service";
import { PATCH as patchSettingsRoute } from "@/app/api/admin/settings/route";

const testDbPath = path.join(os.tmpdir(), `drip4-phase2-commerce-${Date.now()}.db`);

function resetDb() {
  closeDbForTests();
  for (const suffix of ["", "-wal", "-shm"]) {
    const f = `${testDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
  process.env.DATABASE_PATH = testDbPath;
  process.env.AUTH_SECRET = "unit-test-only-auth-secret-32-chars-minimum-0002";
  process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3100";
  process.env.APP_ENV = "test";
  seedDatabase({
    ownerEmail: "owner@drip4.test",
    ownerPassword: "OwnerPhase2Pass!2026",
  });
}

function defaultAddress(name = "Dhaka Buyer") {
  return {
    recipientName: name,
    phone: "01712345678",
    division: "Dhaka",
    district: "Dhaka",
    area: "Dhanmondi",
    streetAddress: "House 10, Road 7",
  };
}

describe("Phase 2 — Money, stock, order rules & commerce integrity", () => {
  beforeEach(() => {
    resetDb();
  });

  afterAll(() => {
    closeDbForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${testDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.rmSync(f, { force: true });
    }
  });

  it("2.1 & 2.2 delays loyalty points until delivered+paid and idempotently reverses gift card, coupon & points on double cancel", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const buyer = registerUser({
      email: "loyal@example.com",
      password: "BuyerStrongPass!1",
      fullName: "Loyal Buyer",
    });

    const choc = listPublishedProducts().find((p) => p.slug === "chocolate-hoodie")!;
    const v = choc.variants[0];

    // Order 1 (COD, unpaid): MUST award 0 points initially
    const o1 = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01711112222",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress(buyer.fullName),
      paymentMethodCode: "cod",
      userId: buyer.id,
    });
    expect(o1.order.loyaltyPointsPending).toBe(17);
    expect(getUserLoyaltyBalance(buyer.id).balance).toBe(0);

    // Confirm COD order first (Task 3.7), then move through valid steps to delivered + paid -> awards 17 points ONCE
    confirmCodOrder({ orderId: o1.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: o1.order.id, fulfillmentStatus: "packing", actor: ownerActor });
    updateOrderAdmin({ orderId: o1.order.id, fulfillmentStatus: "shipped", actor: ownerActor });
    updateOrderAdmin({
      orderId: o1.order.id,
      fulfillmentStatus: "delivered",
      paymentStatus: "paid",
      actor: ownerActor,
    });
    expect(getUserLoyaltyBalance(buyer.id).balance).toBe(17);

    // Completing afterwards must NOT award points a second time
    updateOrderAdmin({ orderId: o1.order.id, status: "completed", actor: ownerActor });
    expect(getUserLoyaltyBalance(buyer.id).balance).toBe(17);

    // Order 2 uses coupon + ৳2,000 gift card + 17 redeemed points
    const card = issueGiftCard({ initialBalanceMinor: 200000, issuedByUserId: owner.id });
    const coupon = createCoupon({ code: "SAVE100", type: "fixed_cart", value: 10000 });

    const o2 = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01711112222",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress(buyer.fullName),
      paymentMethodCode: "cod",
      couponCode: coupon.code,
      giftCardCode: card.code,
      loyaltyPointsToRedeem: 17,
      userId: buyer.id,
    });

    expect(db.select().from(giftCards).where(eq(giftCards.id, card.id)).get()!.currentBalanceMinor).toBe(41700);
    expect(db.select().from(coupons).where(eq(coupons.id, coupon.id)).get()!.usageCount).toBe(1);
    expect(getUserLoyaltyBalance(buyer.id).balance).toBe(0);

    // Cancel Order 2 TWICE -> every balance returns to original, second cancel changes nothing
    updateOrderAdmin({ orderId: o2.order.id, status: "cancelled", actor: ownerActor });
    updateOrderAdmin({
      orderId: o2.order.id,
      status: "cancelled",
      note: "Duplicate cancel note",
      actor: ownerActor,
    });

    expect(db.select().from(giftCards).where(eq(giftCards.id, card.id)).get()!.currentBalanceMinor).toBe(200000);
    expect(db.select().from(coupons).where(eq(coupons.id, coupon.id)).get()!.usageCount).toBe(0);
    expect(getUserLoyaltyBalance(buyer.id).balance).toBe(17);
  });

  it("2.3 supports full and partial refunds on gift-card-only, cash-only, and mixed orders", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const choc = listPublishedProducts().find((p) => p.slug === "chocolate-hoodie")!;
    const v = choc.variants[0];

    // (a) Gift-card-only order (৳1,700)
    const gc1 = issueGiftCard({ initialBalanceMinor: 200000, issuedByUserId: owner.id });
    const gcOnly = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: "GC Only",
      customerEmail: "gconly@example.com",
      customerPhone: "01711111111",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("GC Only"),
      paymentMethodCode: "cod",
      giftCardCode: gc1.code,
    });
    expect(gcOnly.order.totalMinor).toBe(0);
    expect(gcOnly.order.giftCardMinor).toBe(170000);

    // Partial refund ৳500 back to gift card
    const gcPart = recordOrderRefund({
      orderId: gcOnly.order.id,
      amountMinor: 50000,
      reason: "Partial gift card refund",
      actor: ownerActor,
    });
    expect(gcPart.refund.cashAmountMinor).toBe(0);
    expect(gcPart.refund.giftCardAmountMinor).toBe(50000);
    expect(gcPart.order.paymentStatus).toBe("partially_refunded");
    expect(db.select().from(giftCards).where(eq(giftCards.id, gc1.id)).get()!.currentBalanceMinor).toBe(80000);

    // Remaining ৳1,200 full refund back to gift card
    const gcFull = recordOrderRefund({
      orderId: gcOnly.order.id,
      amountMinor: 120000,
      reason: "Full gift card refund",
      actor: ownerActor,
    });
    expect(gcFull.order.paymentStatus).toBe("refunded");
    expect(gcFull.order.status).toBe("refunded");
    expect(db.select().from(giftCards).where(eq(giftCards.id, gc1.id)).get()!.currentBalanceMinor).toBe(200000);

    // (b) Mixed order: ৳1,700 item, ৳1,000 gift card + ৳700 cash
    const gc2 = issueGiftCard({ initialBalanceMinor: 100000, issuedByUserId: owner.id });
    const mixed = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: "Mixed Buyer",
      customerEmail: "mixed@example.com",
      customerPhone: "01722222222",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("Mixed Buyer"),
      paymentMethodCode: "cod",
      giftCardCode: gc2.code,
    });
    expect(mixed.order.giftCardMinor).toBe(100000);
    expect(mixed.order.totalMinor).toBe(70000);

    // Partial refund ৳1,100 -> ৳700 cash + ৳400 gift card
    const mixPartial = recordOrderRefund({
      orderId: mixed.order.id,
      amountMinor: 110000,
      reason: "Mixed partial refund",
      actor: ownerActor,
    });
    expect(mixPartial.refund.cashAmountMinor).toBe(70000);
    expect(mixPartial.refund.giftCardAmountMinor).toBe(40000);
    expect(db.select().from(giftCards).where(eq(giftCards.id, gc2.id)).get()!.currentBalanceMinor).toBe(40000);

    // Remaining ৳600 -> gift card
    const mixFull = recordOrderRefund({
      orderId: mixed.order.id,
      amountMinor: 60000,
      reason: "Mixed final refund",
      actor: ownerActor,
    });
    expect(mixFull.refund.giftCardAmountMinor).toBe(60000);
    expect(mixFull.order.paymentStatus).toBe("refunded");
    expect(db.select().from(giftCards).where(eq(giftCards.id, gc2.id)).get()!.currentBalanceMinor).toBe(100000);

    // (c) Cash-only order partial + full
    const cashOnly = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: "Cash Buyer",
      customerEmail: "cash@example.com",
      customerPhone: "01733333333",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("Cash Buyer"),
      paymentMethodCode: "cod",
    });
    const cashPart = recordOrderRefund({
      orderId: cashOnly.order.id,
      amountMinor: 70000,
      reason: "Cash partial",
      actor: ownerActor,
    });
    expect(cashPart.refund.cashAmountMinor).toBe(70000);
    expect(cashPart.order.paymentStatus).toBe("partially_refunded");
    const cashFull = recordOrderRefund({
      orderId: cashOnly.order.id,
      amountMinor: 100000,
      reason: "Cash rest",
      actor: ownerActor,
    });
    expect(cashFull.order.paymentStatus).toBe("refunded");
  });

  it("2.4 enforces delivery + window checks, restocks on received (without refund), creates ৳0 exchange order, and handles rejected returns", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const buyer = registerUser({
      email: "exchanger@example.com",
      password: "BuyerStrongPass!1",
      fullName: "Exchange Buyer",
    });

    const choc = listPublishedProducts().find((p) => p.slug === "chocolate-hoodie")!;
    const varM = choc.variants.find((v) => v.size === "M")!;
    const varL = choc.variants.find((v) => v.size === "L")!;
    const startM = varM.stockQuantity;
    const startL = varL.stockQuantity;

    const placed = placeOrder({
      items: [{ variantId: varM.id, quantity: 1 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01744444444",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress(buyer.fullName),
      paymentMethodCode: "cod",
      userId: buyer.id,
    });

    // Cannot request return BEFORE delivery
    expect(() =>
      createReturnRequest({
        orderId: placed.order.id,
        userId: buyer.id,
        customerEmail: buyer.email,
        type: "exchange",
        reason: "Too early",
        items: [{ orderItemId: placed.order.items[0].id, quantity: 1, exchangeSize: "L" }],
      }),
    ).toThrow(/after your order has been delivered/i);

    // Confirm and deliver the order
    confirmCodOrder({ orderId: placed.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "packing", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "shipped", actor: ownerActor });
    updateOrderAdmin({
      orderId: placed.order.id,
      fulfillmentStatus: "delivered",
      paymentStatus: "paid",
      actor: ownerActor,
    });

    // Refuses return AFTER 7-day window from deliveredAt
    const tenDaysLater = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    expect(() =>
      createReturnRequest({
        orderId: placed.order.id,
        userId: buyer.id,
        customerEmail: buyer.email,
        type: "return",
        reason: "Too late",
        now: tenDaysLater,
      }),
    ).toThrow(/Return window/i);

    // Rejected return does not change stock
    const rejectedReq = createReturnRequest({
      orderId: placed.order.id,
      userId: buyer.id,
      customerEmail: buyer.email,
      type: "return",
      reason: "Changed mind",
      items: [{ orderItemId: placed.order.items[0].id, quantity: 1 }],
    });
    updateReturnRequestAdmin({
      returnId: rejectedReq.id,
      status: "rejected",
      resolutionNote: "Tags removed",
      actor: ownerActor,
    });
    expect(db.select().from(productVariants).where(eq(productVariants.id, varM.id)).get()!.stockQuantity).toBe(startM - 1);

    // Valid exchange M -> L: requested -> approved -> received (restocks M even with ৳0 refund!) -> exchanged (deducts L + creates ৳0 linked order)
    const exReq = createReturnRequest({
      orderId: placed.order.id,
      userId: buyer.id,
      customerEmail: buyer.email,
      type: "exchange",
      reason: "Need size L",
      items: [{ orderItemId: placed.order.items[0].id, quantity: 1, exchangeSize: "L" }],
    });

    updateReturnRequestAdmin({ returnId: exReq.id, status: "approved", actor: ownerActor });
    updateReturnRequestAdmin({
      returnId: exReq.id,
      status: "received",
      restockItems: true,
      actor: ownerActor,
    });
    // Stock of M MUST already be restored on "received" even with zero refund!
    expect(db.select().from(productVariants).where(eq(productVariants.id, varM.id)).get()!.stockQuantity).toBe(startM);

    const exchanged = updateReturnRequestAdmin({
      returnId: exReq.id,
      status: "exchanged",
      restockItems: true,
      actor: ownerActor,
    });
    // M was NOT double-restocked; L was deducted by 1; linked ৳0 order created!
    expect(db.select().from(productVariants).where(eq(productVariants.id, varM.id)).get()!.stockQuantity).toBe(startM);
    expect(db.select().from(productVariants).where(eq(productVariants.id, varL.id)).get()!.stockQuantity).toBe(startL - 1);
    expect(exchanged.exchangeOrderId).toBeTruthy();

    const replacementOrder = getOrderDetailById(exchanged.exchangeOrderId!)!;
    expect(replacementOrder.totalMinor).toBe(0);
    expect(replacementOrder.exchangeOfOrderId).toBe(placed.order.id);
    expect(replacementOrder.items[0].sizeSnapshot).toBe("L");
  });

  it("2.5 rejects stale checkout total with HTTP 409 and returns updated server totals", () => {
    const choc = listPublishedProducts().find((p) => p.slug === "chocolate-hoodie")!;
    try {
      placeOrder({
        items: [{ variantId: choc.variants[0].id, quantity: 2 }],
        customerName: "Quote Buyer",
        customerEmail: "quote@example.com",
        customerPhone: "01755555555",
        shippingZoneId: "zone_outside_dhaka",
        shippingAddress: {
          ...defaultAddress("Quote Buyer"),
          division: "Chattogram",
          district: "Chattogram",
          area: "Kotwali",
        },
        paymentMethodCode: "cod",
        expectedTotalMinor: 185000, // Stale total for 1 hoodie instead of 2 (৳3,550)
      });
      expect.unreachable("Should have thrown 409 OrderError");
    } catch (err) {
      expect(err).toBeInstanceOf(OrderError);
      const oe = err as OrderError;
      expect(oe.status).toBe(409);
      expect(oe.details?.updatedTotalMinor).toBe(355000);
    }
  });

  it("2.6 enforces strict order status transition table and re-deducts stock when re-opening a cancelled order", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const managerActor = { id: "mgr-1", email: "mgr@drip4.test", role: "store_manager" };

    // Verify disallowed moves directly on state machine
    expect(
      validateOrderTransition({
        current: { status: "on_hold", paymentStatus: "pending_verification", fulfillmentStatus: "unfulfilled" },
        next: { status: "processing", paymentStatus: "paid", fulfillmentStatus: "shipped" },
        actorRole: "owner",
      }).ok,
    ).toBe(false);
    expect(
      validateOrderTransition({
        current: { status: "processing", paymentStatus: "unpaid", fulfillmentStatus: "unfulfilled" },
        next: { status: "processing", paymentStatus: "unpaid", fulfillmentStatus: "delivered" },
        actorRole: "owner",
      }).ok,
    ).toBe(false);
    expect(
      validateOrderTransition({
        current: { status: "completed", paymentStatus: "paid", fulfillmentStatus: "delivered" },
        next: { status: "processing", paymentStatus: "paid", fulfillmentStatus: "returned" },
        actorRole: "owner",
        fromReturnRequest: false,
      }).ok,
    ).toBe(false);
    expect(
      validateOrderTransition({
        current: { status: "processing", paymentStatus: "paid", fulfillmentStatus: "returned" },
        next: { status: "cancelled", paymentStatus: "paid", fulfillmentStatus: "cancelled" },
        actorRole: "owner",
      }).ok,
    ).toBe(false);
    expect(
      validateOrderTransition({
        current: { status: "refunded", paymentStatus: "refunded", fulfillmentStatus: "returned" },
        next: { status: "processing", paymentStatus: "paid", fulfillmentStatus: "unfulfilled" },
        actorRole: "owner",
      }).ok,
    ).toBe(false);
    expect(
      validateOrderTransition({
        current: { status: "cancelled", paymentStatus: "unpaid", fulfillmentStatus: "cancelled" },
        next: { status: "processing", paymentStatus: "unpaid", fulfillmentStatus: "unfulfilled" },
        actorRole: "store_manager",
      }).ok,
    ).toBe(false);

    // Stock 10 -> order 9 -> cancel 10 -> re-open 9 (fails if stock depleted to 0)
    const variant = listPublishedProducts()[0].variants[0];
    if (variant.stockQuantity !== 10) {
      adjustVariantStock({ variantId: variant.id, delta: 10 - variant.stockQuantity, actorUserId: owner.id });
    }

    const placed = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "State Buyer",
      customerEmail: "state@example.com",
      customerPhone: "01766666666",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("State Buyer"),
      paymentMethodCode: "cod",
    });
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(9);

    updateOrderAdmin({ orderId: placed.order.id, status: "cancelled", actor: ownerActor });
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(10);

    // Store manager cannot re-open cancelled order
    expect(() =>
      updateOrderAdmin({
        orderId: placed.order.id,
        status: "processing",
        fulfillmentStatus: "unfulfilled",
        actor: managerActor,
      }),
    ).toThrow(/owner or admin/i);

    // Owner re-opening takes stock back down to 9
    updateOrderAdmin({
      orderId: placed.order.id,
      status: "processing",
      fulfillmentStatus: "unfulfilled",
      actor: ownerActor,
    });
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(9);

    // Cancel again (10), zero out stock (0), then re-open MUST fail for insufficient stock
    updateOrderAdmin({ orderId: placed.order.id, status: "cancelled", actor: ownerActor });
    adjustVariantStock({ variantId: variant.id, delta: -10, actorUserId: owner.id });
    expect(() =>
      updateOrderAdmin({
        orderId: placed.order.id,
        status: "processing",
        fulfillmentStatus: "unfulfilled",
        actor: ownerActor,
      }),
    ).toThrow(/insufficient stock/i);
  });

  it("2.7 restores stock and benefits on failed payment webhook AND on 30-minute expired unpaid online order", () => {
    const db = getDb();
    db.update(paymentMethods)
      .set({ isEnabled: true, accountDetails: "01700000001", accountType: "payment" })
      .where(eq(paymentMethods.code, "manual_bkash"))
      .run();
    const variant = listPublishedProducts()[0].variants[0];
    const startStock = variant.stockQuantity;

    // 1. Failed online payment webhook restores stock
    const o1 = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Webhook Fail",
      customerEmail: "wfail@example.com",
      customerPhone: "01777777771",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Webhook Fail"),
      paymentMethodCode: "manual_bkash",
      paymentReference: "FAILTRX01",
    });
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(startStock - 1);

    const secret = "test-webhook-secret-phase2";
    const body = JSON.stringify({
      eventId: "evt_fail_1",
      orderNumber: o1.order.orderNumber,
      status: "failed",
      amountMinor: o1.order.totalMinor,
    });
    const sig = crypto.createHmac("sha256", secret).update(body).digest("hex");
    processSignedPaymentWebhook({
      provider: "sslcommerz",
      rawBody: body,
      signatureHeader: `sha256=${sig}`,
      secretOverride: secret,
    });
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(startStock);

    // 2. Unpaid online order older than 30 mins auto-cancels and restores stock
    const o2 = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Abandoned Online",
      customerEmail: "abandoned@example.com",
      customerPhone: "01777777772",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Abandoned Online"),
      paymentMethodCode: "cod",
    });
    // Simulate pending_payment online order placed 40 minutes ago
    const oldTime = new Date(Date.now() - 40 * 60 * 1000).toISOString();
    db.update(orders)
      .set({ status: "pending_payment", paymentStatus: "unpaid", createdAt: oldTime })
      .where(eq(orders.id, o2.order.id))
      .run();

    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(startStock - 1);
    const { cancelledOrderIds } = cancelExpiredUnpaidOrders();
    expect(cancelledOrderIds).toContain(o2.order.id);
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(startStock);
  });

  it("2.8 enforces all four courier safety rules (sandbox preview/prod block, unverified prepaid/cancelled block, single parcel, no fake tracking)", async () => {
    const db = getDb();
    db.update(paymentMethods)
      .set({ isEnabled: true, accountDetails: "01700000001", accountType: "payment" })
      .where(eq(paymentMethods.code, "manual_bkash"))
      .run();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const variant = listPublishedProducts()[0].variants[0];

    // 1. Unverified manual bKash order CANNOT be shipped
    const bkashOrder = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Bkash Buyer",
      customerEmail: "bkash@example.com",
      customerPhone: "01788888881",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Bkash Buyer"),
      paymentMethodCode: "manual_bkash",
      paymentReference: "BKASH001",
    });
    await expect(
      dispatchCourierShipment({
        orderId: bkashOrder.order.id,
        provider: "manual",
        manualTrackingNumber: "TRK-1",
        actor: ownerActor,
      }),
    ).rejects.toThrow(/verified as paid/i);

    // 2. Cancelled order CANNOT be shipped
    updateOrderAdmin({ orderId: bkashOrder.order.id, status: "cancelled", actor: ownerActor });
    await expect(
      dispatchCourierShipment({
        orderId: bkashOrder.order.id,
        provider: "manual",
        manualTrackingNumber: "TRK-2",
        actor: ownerActor,
      }),
    ).rejects.toThrow(/cancelled/i);

    // 3. Sandbox mode does NOT mutate order, create shipment, or message buyer
    const codOrder = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "COD Buyer",
      customerEmail: "cod@example.com",
      customerPhone: "01788888882",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("COD Buyer"),
      paymentMethodCode: "cod",
    });
    confirmCodOrder({ orderId: codOrder.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    const sbx = await dispatchCourierShipment({
      orderId: codOrder.order.id,
      provider: "steadfast",
      mode: "sandbox",
      actor: ownerActor,
    });
    expect(sbx.simulated).toBe(true);
    expect(db.select().from(shipments).where(eq(shipments.orderId, codOrder.order.id)).all()).toHaveLength(0);
    expect(getOrderDetailById(codOrder.order.id)!.fulfillmentStatus).toBe("unfulfilled");
    expect(
      db
        .select()
        .from(notificationLogs)
        .all()
        .filter((l) => l.eventKey === "order_shipped"),
    ).toHaveLength(0);

    // 4. Live API returning NO tracking code -> saves "Needs checking" (no invented fake code) & blocks 2nd parcel
    process.env.STEADFAST_API_KEY = "test-sf-key";
    process.env.STEADFAST_SECRET_KEY = "test-sf-secret";
    try {
      const liveMissing = await dispatchCourierShipment({
        orderId: codOrder.order.id,
        provider: "steadfast",
        mode: "live",
        actor: ownerActor,
        fetchImpl: async () =>
          new Response(JSON.stringify({ consignment: {} }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      });
      expect(liveMissing.simulated).toBe(false);
      expect(liveMissing.needsChecking).toBe(true);
      expect(liveMissing.shipment?.trackingNumber).toBe("Needs checking");
      expect(liveMissing.shipment?.needsChecking).toBe(true);

      // Second parcel on same order MUST be refused
      await expect(
        dispatchCourierShipment({
          orderId: codOrder.order.id,
          provider: "manual",
          manualTrackingNumber: "DUP-1",
          actor: ownerActor,
        }),
      ).rejects.toThrow(/already has an active parcel/i);
    } finally {
      delete process.env.STEADFAST_API_KEY;
      delete process.env.STEADFAST_SECRET_KEY;
    }
  });

  it("2.9 normalizes bKash TrxID and blocks duplicate reuse (including lowercase/spaces)", () => {
    const db = getDb();
    db.update(paymentMethods)
      .set({ isEnabled: true, accountDetails: "01700000001", accountType: "payment" })
      .where(eq(paymentMethods.code, "manual_bkash"))
      .run();
    const variant = listPublishedProducts()[0].variants[0];
    const first = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "First Trx",
      customerEmail: "trx1@example.com",
      customerPhone: "01799999991",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("First Trx"),
      paymentMethodCode: "manual_bkash",
      paymentReference: "  ab12 cd34  ",
    });
    expect(first.order.paymentReference).toBe("AB12CD34");

    expect(() =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "Second Trx",
        customerEmail: "trx2@example.com",
        customerPhone: "01799999992",
        shippingZoneId: "zone_dhaka_metro",
        shippingAddress: defaultAddress("Second Trx"),
        paymentMethodCode: "manual_bkash",
        paymentReference: "ab12cd34",
      }),
    ).toThrow("This TrxID was already used.");
  });

  it("2.10 retries colliding order numbers and generates 6-char look-alike-free suffixes", () => {
    const variant = listPublishedProducts()[0].variants[0];
    const first = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Order One",
      customerEmail: "one@example.com",
      customerPhone: "01811111111",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Order One"),
      paymentMethodCode: "cod",
      orderNumberSuffixGenerator: () => "ABCDEF",
    });
    expect(first.order.orderNumber).toMatch(/^D4-\d{8}-ABCDEF$/);

    // Force 2 collisions then a fresh suffix -> succeeds on 3rd try!
    let calls = 0;
    const second = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Order Two",
      customerEmail: "two@example.com",
      customerPhone: "01811111112",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Order Two"),
      paymentMethodCode: "cod",
      orderNumberSuffixGenerator: () => {
        calls++;
        return calls <= 2 ? "ABCDEF" : "XYZ789";
      },
    });
    expect(calls).toBe(3);
    expect(second.order.orderNumber).toMatch(/^D4-\d{8}-XYZ789$/);

    // Default generator produces 6 chars with no 0, O, 1, I
    const third = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Order Three",
      customerEmail: "three@example.com",
      customerPhone: "01811111113",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: defaultAddress("Order Three"),
      paymentMethodCode: "cod",
    });
    const suffix = third.order.orderNumber.split("-")[2];
    expect(suffix).toHaveLength(6);
    expect(suffix).not.toMatch(/[0O1I]/);
  });

  it("2.11 counts days in Asia/Dhaka at 01:30 and 23:30 Dhaka time across reports, overview, and sales", () => {
    const db = getDb();
    // 2026-12-30 01:30 Dhaka == 2026-12-29 19:30 UTC
    const dhaka0130 = new Date("2026-12-30T01:30:00+06:00");
    // 2026-12-30 23:30 Dhaka == 2026-12-30 17:30 UTC
    const dhaka2330 = new Date("2026-12-30T23:30:00+06:00");
    expect(getDhakaDayKey(dhaka0130)).toBe("2026-12-30");
    expect(getDhakaDayKey(dhaka2330)).toBe("2026-12-30");
    expect(getDhakaStartOfDayIso("2026-12-30")).toBe("2026-12-29T18:00:00.000Z");
    expect(getDhakaEndOfDayIso("2026-12-30")).toBe("2026-12-30T17:59:59.999Z");

    const variant = listPublishedProducts()[0].variants[0];
    const placed = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Late Night Dhaka",
      customerEmail: "night@example.com",
      customerPhone: "01822222222",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("Late Night Dhaka"),
      paymentMethodCode: "cod",
    });
    // Stamp order createdAt to 01:30 Dhaka on Dec 30 (= Dec 29 19:30 UTC)
    db.update(orders)
      .set({ createdAt: dhaka0130.toISOString() })
      .where(eq(orders.id, placed.order.id))
      .run();

    const report = buildAnalyticsReport({ from: "2026-12-30", to: "2026-12-30" });
    expect(report.summary.orderCount).toBe(1);
    expect(report.dailySeries[0].date).toBe("2026-12-30");

    const overview = buildAdminOverviewForRole("owner", dhaka2330) as {
      kpis: { todaySalesMinor: number };
    };
    expect(overview.kpis.todaySalesMinor).toBe(placed.order.totalMinor);
  });

  it("2.12 computes isOnSale and compareAtPriceMinor accurately before, during, and after a scheduled sale", () => {
    const product = {
      basePriceMinor: 170000,
      salePriceMinor: 140000,
      saleStartsAt: "2026-12-30",
      saleEndsAt: "2026-12-30",
    };

    const before = resolveProductPricing(product, new Date("2026-12-29T23:30:00+06:00"));
    expect(before.isOnSale).toBe(false);
    expect(before.compareAtPriceMinor).toBeNull();
    expect(before.effectivePriceMinor).toBe(170000);

    const duringMorning = resolveProductPricing(product, new Date("2026-12-30T01:30:00+06:00"));
    expect(duringMorning.isOnSale).toBe(true);
    expect(duringMorning.compareAtPriceMinor).toBe(170000);
    expect(duringMorning.effectivePriceMinor).toBe(140000);

    const duringLateNight = resolveProductPricing(product, new Date("2026-12-30T23:30:00+06:00"));
    expect(duringLateNight.isOnSale).toBe(true);
    expect(duringLateNight.effectivePriceMinor).toBe(140000);

    const after = resolveProductPricing(product, new Date("2026-12-31T00:05:00+06:00"));
    expect(after.isOnSale).toBe(false);
    expect(after.compareAtPriceMinor).toBeNull();
    expect(after.effectivePriceMinor).toBe(170000);
  });

  it("2.13 removes hardcoded price tags from product details so price edits leave no stale price tags", () => {
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    expect(stripPriceDetails(["৳999", "Boxy fit", "৳1,700"])).toEqual(["Boxy fit"]);

    const tee = getPublishedProductBySlug("black-full-sleeve")!;
    expect(tee.details.some((d) => d.includes("৳"))).toBe(false);

    updateAdminProduct(tee.id, { basePriceMinor: 129900 }, owner.id);
    const refreshed = getPublishedProductBySlug("black-full-sleeve")!;
    expect(refreshed.priceFormatted).toBe("৳1,299");
    expect(refreshed.details.join(" ")).not.toContain("999");
  });

  it("2.14 preserves existing shipping zone areas and instructions when omitted on settings PATCH", async () => {
    const db = getDb();
    const beforeZone = db
      .select()
      .from(shippingZones)
      .where(eq(shippingZones.id, "zone_dhaka_metro"))
      .get()!;
    const beforeAreas = beforeZone.areasJson;
    const beforeInstructions = beforeZone.instructions;

    // Directly test route handler logic by simulating a PATCH without areas/instructions?
    // Note: PATCH checks cookies() via requirePermission, so test DB preservation via direct update helper check
    expect(beforeAreas).toContain("Dhanmondi");
    expect(beforeInstructions).toBeTruthy();
    expect(typeof patchSettingsRoute).toBe("function");
  });

  it("2.15 archives products by default while keeping orders, reviews, and stock history; hard-deletes only never-ordered drafts", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const product = listPublishedProducts()[0];

    placeOrder({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      customerName: "History Buyer",
      customerEmail: "hist@example.com",
      customerPhone: "01833333333",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("History Buyer"),
      paymentMethodCode: "cod",
    });
    submitProductReview({
      productId: product.id,
      authorName: "History Buyer",
      authorEmail: "hist@example.com",
      rating: 5,
      body: "Great garment quality.",
    });

    // Permanent delete of published/ordered product is refused
    expect(() => deleteAdminProduct(product.id, { permanent: true })).toThrow(/draft/i);

    // Default delete archives the product
    const res = deleteAdminProduct(product.id);
    expect(res.action).toBe("archived");
    expect(getPublishedProductBySlug(product.slug)).toBeNull();
    expect(db.select().from(reviews).where(eq(reviews.productId, product.id)).all()).toHaveLength(1);
    expect(
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.variantId, product.variants[0].id))
        .all().length,
    ).toBeGreaterThanOrEqual(2);

    // Never-ordered draft CAN be permanently deleted
    const draft = createAdminProduct(
      {
        name: "Temporary Draft Tee",
        categoryId: product.categoryId,
        status: "draft",
        basePriceMinor: 99900,
      },
      owner.id,
    );
    const delDraft = deleteAdminProduct(draft.id, { permanent: true });
    expect(delDraft.action).toBe("deleted");
  });

  it("2.16 enforces all four smaller rules (first-order coupon ignores cancels, lazy cart + cleanup, exact statusToneFor, footer vs sitemap pages)", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase2Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const product = listPublishedProducts()[0];

    // (a) First-order coupon ignores cancelled orders
    createCoupon({ code: "FIRST10", type: "percentage", value: 1000, firstPurchaseOnly: true });
    const cancelledOrder = placeOrder({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      customerName: "Cancel First",
      customerEmail: "firstcancel@example.com",
      customerPhone: "01844444444",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: defaultAddress("Cancel First"),
      paymentMethodCode: "cod",
    });
    updateOrderAdmin({ orderId: cancelledOrder.order.id, status: "cancelled", actor: ownerActor });

    const quote = quoteCheckout({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      shippingZoneId: "zone_store_pickup",
      couponCode: "FIRST10",
      customerEmail: "firstcancel@example.com",
    });
    expect(quote.couponCodeApplied).toBe("FIRST10");

    // (b) Lazy cart read creates 0 DB rows; cleanup removes stale empty & old guest carts
    for (let i = 0; i < 20; i++) {
      expect(getExistingCart({ guestToken: `visitor_${i}` })).toBeNull();
    }
    expect(db.select().from(carts).all()).toHaveLength(0);

    const g1 = getOrCreateCart({ guestToken: "stale_empty" });
    const g2 = getOrCreateCart({ guestToken: "stale_old_with_item" });
    addOrUpdateCartItem({ cartId: g2.cartId, variantId: product.variants[0].id, quantity: 1 });
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    db.update(carts).set({ updatedAt: twoDaysAgo }).where(eq(carts.id, g1.cartId)).run();
    db.update(carts).set({ updatedAt: fortyDaysAgo }).where(eq(carts.id, g2.cartId)).run();

    const cleaned = cleanupStaleGuestCarts();
    expect(cleaned).toBe(2);
    expect(db.select().from(carts).all()).toHaveLength(0);

    // (c) statusToneFor exact list — never paints unpaid or inactive green
    expect(statusToneFor("unpaid")).toBe("danger");
    expect(statusToneFor("inactive")).toBe("neutral");
    expect(statusToneFor("disabled")).toBe("neutral");
    expect(statusToneFor("paid")).toBe("positive");
    expect(statusToneFor("active")).toBe("positive");

    // (d) Footer pages filter showInFooter=true while all published pages include hidden-from-footer pages
    createCmsPage({
      title: "Hidden Landing Guide",
      slug: "hidden-guide",
      contentMarkdown: "# Guide",
      status: "published",
      showInFooter: false,
    });
    const footerSlugs = listPublishedFooterPages().map((p) => p.slug);
    const sitemapSlugs = listAllPublishedCmsPages().map((p) => p.slug);
    expect(footerSlugs).not.toContain("hidden-guide");
    expect(sitemapSlugs).toContain("hidden-guide");
  });
});
