import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDbForTests, getDb } from "@/db";
import { productVariants } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  listNotificationLogs,
  sendNotificationEvent,
} from "@/lib/adapters/notifications";
import {
  authenticateUser,
  consumePasswordResetToken,
  createPasswordResetToken,
  exportCustomerPrivacyData,
  registerUser,
} from "@/lib/domain/auth";
import { listPublishedProducts } from "@/lib/domain/catalog-service";
import { confirmCodOrder } from "@/lib/domain/cod-service";
import {
  createCmsPage,
  getPublishedCmsPageBySlug,
  updateCmsPage,
} from "@/lib/domain/cms-service";
import {
  adjustVariantStock,
  releaseExpiredReservations,
  reserveStockForSession,
} from "@/lib/domain/inventory";
import { placeOrder, quoteCheckout, updateOrderAdmin } from "@/lib/domain/orders-service";
import { createCoupon } from "@/lib/domain/promotions-service";
import {
  buildAnalyticsReport,
  exportOrdersCsv,
  exportProductsCsv,
  importProductsCsv,
} from "@/lib/domain/reports-service";
import {
  createReturnRequest,
  recordOrderRefund,
  updateReturnRequestAdmin,
} from "@/lib/domain/returns-service";
import {
  addToWishlist,
  listApprovedProductReviews,
  listUserWishlistProductIds,
  moderateReview,
  removeFromWishlist,
  submitProductReview,
} from "@/lib/domain/reviews-service";
import {
  beginUserTotpSetup,
  confirmUserTotpSetup,
  generateTotpCode,
} from "@/lib/domain/totp";

let tempDir: string;
let prevDbPath: string | undefined;

beforeEach(() => {
  prevDbPath = process.env.DATABASE_PATH;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-p2-"));
  process.env.DATABASE_PATH = path.join(tempDir, "test.db");
  closeDbForTests();
  seedDatabase({ ownerEmail: "owner@drip4.test", ownerPassword: "Password123!" });
});

afterEach(() => {
  closeDbForTests();
  if (prevDbPath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = prevDbPath;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("Phase 2 (P1) Business Operations", () => {
  it("enforces category-scoped, per-customer, and first-purchase coupon rules", () => {
    const catalog = listPublishedProducts();
    const hoodie = catalog.find((p) => p.slug === "chocolate-hoodie")!;
    const tee = catalog.find((p) => p.slug === "black-full-sleeve")!;

    createCoupon({
      code: "HOODIE20",
      type: "percentage",
      value: 2000, // 20%
      applicableCategoryIds: [hoodie.categoryId],
      perCustomerLimit: 1,
      firstPurchaseOnly: true,
    });

    // Does NOT apply to full-sleeve tee category
    expect(() =>
      quoteCheckout({
        items: [{ variantId: tee.variants[0].id, quantity: 1 }],
        shippingZoneId: "zone_dhaka_metro",
        couponCode: "HOODIE20",
        customerEmail: "newbuyer@example.com",
      }),
    ).toThrow(/does not apply/i);

    // Applies 20% only to hoodie subtotal (৳1,700 -> ৳340 off)
    const quote = quoteCheckout({
      items: [
        { variantId: hoodie.variants[0].id, quantity: 1 },
        { variantId: tee.variants[0].id, quantity: 1 },
      ],
      shippingZoneId: "zone_dhaka_metro",
      couponCode: "HOODIE20",
      customerEmail: "newbuyer@example.com",
    });
    expect(quote.totals.subtotalMinor).toBe(269900);
    expect(quote.totals.discountMinor).toBe(34000);

    // Place order with HOODIE20 -> second order by same buyer is blocked
    placeOrder({
      items: [{ variantId: hoodie.variants[0].id, quantity: 1 }],
      customerName: "First Buyer",
      customerEmail: "newbuyer@example.com",
      customerPhone: "01710000001",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: "First Buyer",
        phone: "01710000001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Road 11",
      },
      paymentMethodCode: "cod",
      couponCode: "HOODIE20",
    });

    expect(() =>
      quoteCheckout({
        items: [{ variantId: hoodie.variants[0].id, quantity: 1 }],
        shippingZoneId: "zone_dhaka_metro",
        couponCode: "HOODIE20",
        customerEmail: "newbuyer@example.com",
      }),
    ).toThrow(/per-customer limit|first-time/i);
  });

  it("holds variant stock via checkout reservations and releases after expiry", () => {
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const variant = listPublishedProducts()[0].variants[0];
    adjustVariantStock({
      variantId: variant.id,
      delta: 1 - variant.stockQuantity,
      actorUserId: owner.id,
    });

    const t0 = new Date("2026-06-01T10:00:00.000Z");
    reserveStockForSession({
      sessionKey: "session_A",
      items: [{ variantId: variant.id, quantity: 1 }],
      ttlMinutes: 10,
      now: t0,
    });

    // Session B cannot reserve the same last unit while Session A holds it
    expect(() =>
      reserveStockForSession({
        sessionKey: "session_B",
        items: [{ variantId: variant.id, quantity: 1 }],
        ttlMinutes: 10,
        now: new Date("2026-06-01T10:05:00.000Z"),
      }),
    ).toThrow(/available to reserve/i);

    // After TTL expires, expired reservations clear and Session B succeeds
    const cleared = releaseExpiredReservations("2026-06-01T10:15:00.000Z");
    expect(cleared).toBe(1);
    const resB = reserveStockForSession({
      sessionKey: "session_B",
      items: [{ variantId: variant.id, quantity: 1 }],
      ttlMinutes: 10,
      now: new Date("2026-06-01T10:16:00.000Z"),
    });
    expect(resB.reservedCount).toBe(1);
  });

  it("processes returns, partial refunds, selective restocking, and computes exact analytics + CSV roundtrip", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const buyer = registerUser({
      email: "repeat@example.com",
      password: "Password123!",
      fullName: "Repeat Buyer",
    });

    const catalog = listPublishedProducts();
    const choc = catalog.find((p) => p.slug === "chocolate-hoodie")!;
    const variant = choc.variants[0];
    const startStock = variant.stockQuantity;

    // Order 1: 2x Chocolate Hoodie = ৳3,400 (free shipping in Dhaka >= ৳3,000)
    const o1 = placeOrder({
      items: [{ variantId: variant.id, quantity: 2 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01711223344",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: buyer.fullName,
        phone: "01711223344",
        division: "Dhaka",
        district: "Dhaka",
        area: "Gulshan",
        streetAddress: "Road 45",
      },
      paymentMethodCode: "cod",
      userId: buyer.id,
    });
    expect(o1.order.totalMinor).toBe(340000);

    // Order 2 by same buyer: 1x Chocolate Hoodie = ৳1,700 + ৳80 shipping = ৳1,780
    placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01711223344",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: buyer.fullName,
        phone: "01711223344",
        division: "Dhaka",
        district: "Dhaka",
        area: "Gulshan",
        streetAddress: "Road 45",
      },
      paymentMethodCode: "cod",
      userId: buyer.id,
    });

    // Confirm & deliver Order 1 before customer requests a return (Task 2.4 & 3.7)
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    confirmCodOrder({ orderId: o1.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: o1.order.id, fulfillmentStatus: "packing", actor: ownerActor });
    updateOrderAdmin({ orderId: o1.order.id, fulfillmentStatus: "shipped", actor: ownerActor });
    updateOrderAdmin({
      orderId: o1.order.id,
      fulfillmentStatus: "delivered",
      paymentStatus: "paid",
      actor: ownerActor,
    });

    // Customer requests return on Order 1 for 1 unit -> Admin approves -> receives -> refunds ৳1,700 with restock
    const ret = createReturnRequest({
      orderId: o1.order.id,
      userId: buyer.id,
      customerEmail: buyer.email,
      type: "return",
      reason: "Returning 1 of 2 hoodies",
      items: [{ orderItemId: o1.order.items[0].id, quantity: 1 }],
    });

    updateReturnRequestAdmin({
      returnId: ret.id,
      status: "approved",
      actor: ownerActor,
    });
    updateReturnRequestAdmin({
      returnId: ret.id,
      status: "received",
      restockItems: true,
      actor: ownerActor,
    });
    updateReturnRequestAdmin({
      returnId: ret.id,
      status: "refunded",
      resolutionNote: "1 hoodie received back in mint condition",
      issueRefundMinor: 170000,
      restockItems: true,
      actor: ownerActor,
    });

    // Verify stock: start - 2 - 1 + 1 = start - 2
    const afterVariant = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variant.id))
      .get()!;
    expect(afterVariant.stockQuantity).toBe(startStock - 2);

    // Cannot over-refund beyond remaining ৳1,700 on Order 1
    expect(() =>
      recordOrderRefund({
        orderId: o1.order.id,
        amountMinor: 180000,
        reason: "Over-refund attempt",
        actor: { id: owner.id, email: owner.email, role: owner.role },
      }),
    ).toThrow(/exceeds refundable balance/i);

    // Verify exact analytics math:
    // Gross merchandise = 340000 + 170000 = 510000
    // Shipping = 0 + 8000 = 8000
    // Order totals sum = 518000, Refunds = 170000 -> Net Revenue = 348000
    // Unique customers = 1, repeat customers = 1
    const report = buildAnalyticsReport();
    expect(report.summary.grossSalesMinor).toBe(510000);
    expect(report.summary.shippingCollectedMinor).toBe(8000);
    expect(report.summary.refundsMinor).toBe(170000);
    expect(report.summary.netRevenueMinor).toBe(348000);
    expect(report.summary.uniqueCustomers).toBe(1);
    expect(report.summary.repeatCustomers).toBe(1);

    // Verify CSV exports & bulk stock import roundtrip
    const ordersCsv = exportOrdersCsv();
    expect(ordersCsv).toContain(o1.order.orderNumber);
    const prodsCsv = exportProductsCsv();
    expect(prodsCsv).toContain(variant.sku);

    const imported = importProductsCsv(`sku,stock_quantity\r\n${variant.sku},42\r\n`, owner.id);
    expect(imported.updatedVariants).toBe(1);
    const postCsvVar = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variant.id))
      .get()!;
    expect(postCsvVar.stockQuantity).toBe(42);
  });

  it("handles verified-purchase reviews moderation, wishlists, CMS pages, notifications, password reset, privacy export, and TOTP MFA", async () => {
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const buyer = registerUser({
      email: "reviewer@example.com",
      password: "Password123!",
      fullName: "Verified Reviewer",
    });
    const product = listPublishedProducts()[0];

    // Place order so buyer qualifies as verifiedPurchase
    placeOrder({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      customerName: buyer.fullName,
      customerEmail: buyer.email,
      customerPhone: "01755555555",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: {
        recipientName: buyer.fullName,
        phone: "01755555555",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Studio",
      },
      paymentMethodCode: "cod",
      userId: buyer.id,
    });

    // Review starts pending, hidden from public until approved
    const rev = submitProductReview({
      productId: product.id,
      userId: buyer.id,
      authorName: buyer.fullName,
      authorEmail: buyer.email,
      rating: 5,
      title: "Heavyweight drape",
      body: "Thick cotton and crisp graphics.",
    });
    expect(rev.verifiedPurchase).toBe(true);
    expect(listApprovedProductReviews(product.id).count).toBe(0);

    moderateReview(rev.id, { status: "approved", adminReply: "Appreciate the love!" });
    const approved = listApprovedProductReviews(product.id);
    expect(approved.count).toBe(1);
    expect(approved.averageRating).toBe(5);

    // Wishlist add/list/remove
    addToWishlist(buyer.id, product.id);
    expect(listUserWishlistProductIds(buyer.id)).toContain(product.id);
    removeFromWishlist(buyer.id, product.id);
    expect(listUserWishlistProductIds(buyer.id)).not.toContain(product.id);

    // CMS page creation, publication, and draft hiding
    const pg = createCmsPage({
      title: "Size Guide",
      contentMarkdown: "# Size Guide\n\nChest measurements in inches.",
    });
    expect(getPublishedCmsPageBySlug(pg.slug)?.title).toBe("Size Guide");
    updateCmsPage(pg.id, { status: "draft" });
    expect(getPublishedCmsPageBySlug(pg.slug)).toBeNull();

    // Notification failure logs cleanly without throwing
    const failedNotif = await sendNotificationEvent({
      eventKey: "order_placed",
      recipient: buyer.email,
      variables: { customerName: buyer.fullName, orderNumber: "D4-SIM-1" },
      forceFailForTest: true,
    });
    expect(failedNotif.log?.status).toBe("failed");
    expect(listNotificationLogs().length).toBeGreaterThanOrEqual(1);

    // Password reset token lifecycle
    const reset = createPasswordResetToken(buyer.email)!;
    consumePasswordResetToken(reset.rawToken, "BrandNewPass99!");
    expect(authenticateUser(buyer.email, "BrandNewPass99!").id).toBe(buyer.id);
    // Reusing spent token fails
    expect(() => consumePasswordResetToken(reset.rawToken, "AnotherPass99!")).toThrow(
      /invalid or has expired/i,
    );

    // Privacy export contains user's own records
    const exported = exportCustomerPrivacyData(buyer.id);
    expect(exported.profile.email).toBe(buyer.email);
    expect(exported.orders).toHaveLength(1);

    // TOTP MFA setup & enforcement on owner login
    const mfa = beginUserTotpSetup(owner.id);
    const validCode = generateTotpCode(mfa.secret);
    expect(confirmUserTotpSetup(owner.id, validCode)).toBe(true);
    expect(() => authenticateUser("owner@drip4.test", "Password123!")).toThrow("MFA_REQUIRED");
    expect(() => authenticateUser("owner@drip4.test", "Password123!", "000000")).toThrow(
      /authenticator code/i,
    );
    expect(authenticateUser("owner@drip4.test", "Password123!", validCode).id).toBe(owner.id);
  });
});
