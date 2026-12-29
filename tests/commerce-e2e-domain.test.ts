import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDbForTests, getDb } from "@/db";
import { paymentMethods, products, productVariants, stockMovements } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { processSignedPaymentWebhook } from "@/lib/adapters/payments";
import { assertPermission, authenticateUser, registerUser } from "@/lib/domain/auth";
import {
  addOrUpdateCartItem,
  getHydratedCart,
  getOrCreateCart,
  mergeGuestCartIntoUserCart,
} from "@/lib/domain/cart-service";
import { listPublishedProducts, updateAdminProduct } from "@/lib/domain/catalog-service";
import { adjustVariantStock } from "@/lib/domain/inventory";
import {
  getCustomerOrderById,
  getOrderDetailById,
  placeOrder,
  updateOrderAdmin,
} from "@/lib/domain/orders-service";

let tempDir: string;
let prevDbPath: string | undefined;

beforeEach(() => {
  prevDbPath = process.env.DATABASE_PATH;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-test-"));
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

describe("DRIP 4 Commerce Core — Persistence, Inventory, Orders, Security & Webhooks", () => {
  it("seeds all 6 DRIP 4 garments and 24 variants idempotently", () => {
    seedDatabase({ ownerEmail: "owner@drip4.test", ownerPassword: "Password123!" });
    const catalog = listPublishedProducts();
    expect(catalog).toHaveLength(6);
    const totalVariants = catalog.reduce((sum, p) => sum + p.variants.length, 0);
    expect(totalVariants).toBe(24);
  });

  it("persists guest cart and merges cleanly into customer cart on login", () => {
    const catalog = listPublishedProducts();
    const v1 = catalog[0].variants[0];
    const v2 = catalog[1].variants[1];

    const guest = getOrCreateCart({ guestToken: "guest_tok_1" });
    addOrUpdateCartItem({ cartId: guest.cartId, variantId: v1.id, delta: 2 });

    const customer = registerUser({
      email: "buyer@example.com",
      password: "StrongPassword1!",
      fullName: "Test Buyer",
    });
    const userCart = getOrCreateCart({ userId: customer.id });
    addOrUpdateCartItem({ cartId: userCart.cartId, variantId: v2.id, delta: 1 });

    mergeGuestCartIntoUserCart("guest_tok_1", customer.id);
    const merged = getHydratedCart(userCart.cartId);
    expect(merged.itemCount).toBe(3);
    expect(merged.items.map((i) => i.variantId).sort()).toEqual([v1.id, v2.id].sort());
  });

  it("prevents overselling, enforces idempotency, preserves historical price snapshots, and restocks idempotently", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const catalog = listPublishedProducts();
    const choc = catalog.find((p) => p.slug === "chocolate-hoodie")!;
    const variant = choc.variants.find((v) => v.size === "L")!;

    // Set exact stock to 1 unit
    const currentDelta = 1 - variant.stockQuantity;
    adjustVariantStock({ variantId: variant.id, delta: currentDelta, actorUserId: owner.id });

    // Place order #1 for the last 1 unit with idempotencyKey
    const first = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Arafat Rahman",
      customerEmail: "arafat@example.com",
      customerPhone: "01711000001",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: "Arafat Rahman",
        phone: "01711000001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Road 9/A, House 12",
      },
      paymentMethodCode: "cod",
      idempotencyKey: "idem_checkout_001",
    });

    expect(first.deduplicated).toBe(false);
    expect(first.order.subtotalMinor).toBe(170000); // ৳1,700
    expect(first.order.shippingMinor).toBe(8000); // ৳80 Inside Dhaka
    expect(first.order.totalMinor).toBe(178000);

    // Retry with same idempotencyKey -> returns exact same order, does NOT deduct twice or error
    const retry = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Arafat Rahman",
      customerEmail: "arafat@example.com",
      customerPhone: "01711000001",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: "Arafat Rahman",
        phone: "01711000001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Road 9/A, House 12",
      },
      paymentMethodCode: "cod",
      idempotencyKey: "idem_checkout_001",
    });
    expect(retry.deduplicated).toBe(true);
    expect(retry.order.id).toBe(first.order.id);

    // Competing order #2 for the same depleted variant MUST fail (oversell prevention)
    expect(() =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "Second Buyer",
        customerEmail: "second@example.com",
        customerPhone: "01711000002",
        shippingZoneId: "zone_dhaka_metro",
        shippingAddress: {
          recipientName: "Second Buyer",
          phone: "01711000002",
          division: "Dhaka",
          district: "Dhaka",
          area: "Uttara",
          streetAddress: "Sector 7",
        },
        paymentMethodCode: "cod",
        idempotencyKey: "idem_checkout_002",
      }),
    ).toThrow(/insufficient stock/i);

    const depleted = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variant.id))
      .get()!;
    expect(depleted.stockQuantity).toBe(0);

    // Change product price after order -> old order snapshot MUST stay ৳1,700
    updateAdminProduct(choc.id, { basePriceMinor: 210000 }, owner.id);
    const reloadedOrder = getOrderDetailById(first.order.id)!;
    expect(reloadedOrder.items[0].unitPriceMinor).toBe(170000);
    const updatedProduct = db.select().from(products).where(eq(products.id, choc.id)).get()!;
    expect(updatedProduct.basePriceMinor).toBe(210000);

    // Cancel order -> restocks back to 1
    updateOrderAdmin({
      orderId: first.order.id,
      status: "cancelled",
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });
    const afterCancel = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variant.id))
      .get()!;
    expect(afterCancel.stockQuantity).toBe(1);

    // Updating cancelled order again MUST NOT double-restock
    updateOrderAdmin({
      orderId: first.order.id,
      status: "cancelled",
      note: "Confirmed cancellation with customer",
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });
    const afterSecondUpdate = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, variant.id))
      .get()!;
    expect(afterSecondUpdate.stockQuantity).toBe(1);

    const movements = db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.variantId, variant.id))
      .all();
    expect(movements.some((m) => m.reason === "order_deduction" && m.delta === -1)).toBe(true);
    expect(movements.filter((m) => m.reason === "order_cancel_restock")).toHaveLength(1);
  });

  it("enforces RBAC permissions and strict customer data isolation (IDOR)", () => {
    const invStaff = registerUser({
      email: "stock@drip4.test",
      password: "Password123!",
      fullName: "Inventory Staff",
      role: "inventory_staff",
    });
    const custA = registerUser({
      email: "custA@example.com",
      password: "Password123!",
      fullName: "Customer A",
    });
    const custB = registerUser({
      email: "custB@example.com",
      password: "Password123!",
      fullName: "Customer B",
    });

    // Inventory staff can write inventory, cannot refund orders or edit store settings
    expect(assertPermission(invStaff, "inventory:write").id).toBe(invStaff.id);
    expect(() => assertPermission(invStaff, "orders:refund")).toThrow(/permission/i);
    expect(() => assertPermission(invStaff, "settings:write")).toThrow(/permission/i);
    expect(() => assertPermission(custA, "admin:access")).toThrow(/permission/i);

    const catalog = listPublishedProducts();
    const orderA = placeOrder({
      items: [{ variantId: catalog[0].variants[0].id, quantity: 1 }],
      customerName: custA.fullName,
      customerEmail: custA.email,
      customerPhone: "01711111111",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: {
        recipientName: custA.fullName,
        phone: "01711111111",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Studio Pickup",
      },
      paymentMethodCode: "cod",
      userId: custA.id,
    });

    // Customer A can read their order; Customer B gets null (tenant isolation)
    expect(getCustomerOrderById(orderA.order.id, custA.id)?.orderNumber).toBe(
      orderA.order.orderNumber,
    );
    expect(getCustomerOrderById(orderA.order.id, custB.id)).toBeNull();
  });

  it("verifies signed payment webhooks, rejects forged signatures, and blocks duplicate replays", () => {
    const db = getDb();
    db.update(paymentMethods)
      .set({
        isEnabled: true,
        accountDetails: "01700000001",
        accountType: "payment",
        instructions: "Send bKash payment and enter TrxID.",
      })
      .where(eq(paymentMethods.code, "manual_bkash"))
      .run();

    const catalog = listPublishedProducts();
    const placed = placeOrder({
      items: [{ variantId: catalog[0].variants[0].id, quantity: 1 }],
      customerName: "Webhook Buyer",
      customerEmail: "hook@example.com",
      customerPhone: "01722222222",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: "Webhook Buyer",
        phone: "01722222222",
        division: "Dhaka",
        district: "Dhaka",
        area: "Mirpur",
        streetAddress: "Section 10",
      },
      paymentMethodCode: "manual_bkash",
      paymentReference: "TRX998877",
    });

    expect(placed.order.status).toBe("on_hold");
    expect(placed.order.paymentStatus).toBe("pending_verification");

    const webhookSecret = "super-secret-webhook-signing-key";
    const body = JSON.stringify({
      eventId: "evt_ssl_001",
      orderNumber: placed.order.orderNumber,
      status: "paid",
      amountMinor: placed.order.totalMinor,
      transactionRef: "SSL_VAL_998877",
    });
    const validSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(body, "utf8")
      .digest("hex");

    // 1. Tampered signature rejected with 401
    expect(() =>
      processSignedPaymentWebhook({
        provider: "sslcommerz",
        rawBody: body,
        signatureHeader: "deadbeef".repeat(8),
        secretOverride: webhookSecret,
      }),
    ).toThrow(/signature/i);

    // 2. Valid signature transitions order to paid + processing
    const firstHook = processSignedPaymentWebhook({
      provider: "sslcommerz",
      rawBody: body,
      signatureHeader: `sha256=${validSig}`,
      secretOverride: webhookSecret,
    });
    expect(firstHook.processed).toBe(true);
    expect(firstHook.duplicate).toBe(false);
    expect(firstHook.orderStatus).toBe("processing");

    // 3. Replaying same eventId is idempotent (duplicate: true)
    const replayHook = processSignedPaymentWebhook({
      provider: "sslcommerz",
      rawBody: body,
      signatureHeader: `sha256=${validSig}`,
      secretOverride: webhookSecret,
    });
    expect(replayHook.processed).toBe(false);
    expect(replayHook.duplicate).toBe(true);
  });
});
