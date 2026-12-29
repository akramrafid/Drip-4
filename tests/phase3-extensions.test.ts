import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDbForTests, getDb } from "@/db";
import { giftCards } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { dispatchCourierShipment } from "@/lib/adapters/couriers";
import { authenticateUser, registerUser } from "@/lib/domain/auth";
import { listPublishedProducts } from "@/lib/domain/catalog-service";
import { confirmCodOrder } from "@/lib/domain/cod-service";
import { isFeatureEnabled, setFeatureFlag } from "@/lib/domain/feature-flags";
import {
  authenticateApiKeyHeader,
  createApiKey,
  createWebhookEndpoint,
  dispatchOutboundWebhook,
  retryWebhookDelivery,
  revokeApiKey,
  verifyOutboundWebhookSignature,
} from "@/lib/domain/integrations-service";
import { placeOrder, updateOrderAdmin } from "@/lib/domain/orders-service";
import {
  createCoupon,
  getUserLoyaltyBalance,
  issueGiftCard,
} from "@/lib/domain/promotions-service";

let tempDir: string;
let prevDbPath: string | undefined;

beforeEach(() => {
  prevDbPath = process.env.DATABASE_PATH;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-p3-"));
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

describe("Phase 3 (P2) API Keys, Signed Webhooks, Courier Adapters, Feature Flags & Extensions", () => {
  it("enforces Partner REST API v1 key scopes, revocation, and feature flag toggle", () => {
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const key = createApiKey({
      name: "Read-only ERP",
      scopes: ["products:read", "orders:read"],
      createdByUserId: owner.id,
    });

    const ok = authenticateApiKeyHeader(`Bearer ${key.rawKey}`, "products:read");
    expect(ok.keyId).toBe(key.id);

    // Lacks inventory:write scope
    expect(() =>
      authenticateApiKeyHeader(`Bearer ${key.rawKey}`, "inventory:write"),
    ).toThrow(/lacks required scope/i);

    // Feature flag disables API cleanly
    setFeatureFlag("public_api_v1_enabled", false);
    expect(isFeatureEnabled("public_api_v1_enabled")).toBe(false);
    expect(() =>
      authenticateApiKeyHeader(`Bearer ${key.rawKey}`, "products:read"),
    ).toThrow(/disabled/i);

    setFeatureFlag("public_api_v1_enabled", true);
    revokeApiKey(key.id);
    expect(() =>
      authenticateApiKeyHeader(`Bearer ${key.rawKey}`, "products:read"),
    ).toThrow(/revoked/i);
  });

  it("signs outbound webhooks with HMAC-SHA256, records delivery logs, and retries failed deliveries", async () => {
    const ep = createWebhookEndpoint({
      name: "ERP Order Hook",
      url: "https://erp.example.test/hooks/drip4",
      events: ["order.created"],
    });

    const received: { body: string; signature: string }[] = [];

    // 1st attempt fails (HTTP 500)
    const first = await dispatchOutboundWebhook(
      "order.created",
      { orderNumber: "D4-HOOK-1", totalMinor: 99900 },
      {
        transport: async (_url, init) => {
          const headers = init.headers as Record<string, string>;
          received.push({
            body: String(init.body),
            signature: headers["X-Drip4-Signature"],
          });
          return { status: 500, body: "Temporary upstream outage" };
        },
      },
    );

    expect(first).toHaveLength(1);
    expect(first[0].status).toBe("failed");
    expect(first[0].attempts).toBe(1);
    expect(
      verifyOutboundWebhookSignature(received[0].body, received[0].signature, ep.secret),
    ).toBe(true);

    // Retry succeeds (HTTP 200)
    const retried = await retryWebhookDelivery(first[0].id, {
      transport: async () => ({ status: 200, body: "ok" }),
    });
    expect(retried.status).toBe("delivered");
    expect(retried.attempts).toBe(2);
    expect(retried.nextRetryAt).toBeNull();
  });

  it("dispatches Bangladesh courier shipments honestly in Sandbox mode and rejects unconfigured Live mode", async () => {
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const variant = listPublishedProducts()[0].variants[0];
    const placed = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Courier Buyer",
      customerEmail: "courier@example.com",
      customerPhone: "01733333333",
      shippingZoneId: "zone_dhaka_metro",
      shippingAddress: {
        recipientName: "Courier Buyer",
        phone: "01733333333",
        division: "Dhaka",
        district: "Dhaka",
        area: "Mirpur",
        streetAddress: "Road 4",
      },
      paymentMethodCode: "cod",
    });

    // Confirm COD order first (Task 3.7: unconfirmed COD orders cannot be booked with couriers)
    confirmCodOrder({
      orderId: placed.order.id,
      confirmedBy: `staff:${owner.email}`,
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });

    // Live mode without env credentials MUST fail honestly
    await expect(
      dispatchCourierShipment({
        orderId: placed.order.id,
        provider: "steadfast",
        mode: "live",
        actor: { id: owner.id, email: owner.email, role: owner.role },
      }),
    ).rejects.toThrow(/credentials are not configured/i);

    // Non-production Sandbox mode returns a safe preview without mutating order or messaging buyer
    const preview = await dispatchCourierShipment({
      orderId: placed.order.id,
      provider: "steadfast",
      mode: "sandbox",
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });
    expect(preview.simulated).toBe(true);
    expect(preview.dispatchMode).toBe("sandbox");
    expect(preview.shipment).toBeNull();

    // Manual dispatch with real tracking number creates a shipment
    const dispatched = await dispatchCourierShipment({
      orderId: placed.order.id,
      provider: "manual",
      customCourierName: "Local Rider",
      manualTrackingNumber: "LR-998877",
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });
    expect(dispatched.simulated).toBe(false);
    expect(dispatched.shipment?.trackingNumber).toBe("LR-998877");
  });

  it("stacks Coupon -> Loyalty Points -> Gift Card deterministically and deducts gift card balance atomically", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "Password123!");
    const member = registerUser({
      email: "vip@example.com",
      password: "Password123!",
      fullName: "VIP Member",
    });

    const choc = listPublishedProducts().find((p) => p.slug === "chocolate-hoodie")!;
    const v = choc.variants[0];

    // Order 1 earns 17 pending loyalty points once delivered and paid (Task 2.2)
    const o1 = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: member.fullName,
      customerEmail: member.email,
      customerPhone: "01744444444",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: {
        recipientName: member.fullName,
        phone: "01744444444",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Studio",
      },
      paymentMethodCode: "cod",
      userId: member.id,
    });
    expect(getUserLoyaltyBalance(member.id).balance).toBe(0);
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
    expect(getUserLoyaltyBalance(member.id).balance).toBe(17);

    // Issue ৳2,000 gift card + ৳100 fixed coupon
    const card = issueGiftCard({
      initialBalanceMinor: 200000,
      recipientEmail: member.email,
      issuedByUserId: owner.id,
    });
    createCoupon({ code: "SAVE100", type: "fixed_cart", value: 10000 });

    // Order 2: ৳1,700 subtotal - ৳100 coupon - 17 pts (৳17) = ৳1,583
    // Gift card covers full ৳1,583 -> totalMinor = 0, order auto-marked paid, remaining GC balance = ৳417
    const o2 = placeOrder({
      items: [{ variantId: v.id, quantity: 1 }],
      customerName: member.fullName,
      customerEmail: member.email,
      customerPhone: "01744444444",
      shippingZoneId: "zone_store_pickup",
      shippingAddress: {
        recipientName: member.fullName,
        phone: "01744444444",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Studio",
      },
      paymentMethodCode: "cod",
      couponCode: "SAVE100",
      loyaltyPointsToRedeem: 17,
      giftCardCode: card.code,
      userId: member.id,
    });

    expect(o2.order.discountMinor).toBe(10000);
    expect(o2.order.loyaltyDiscountMinor).toBe(1700);
    expect(o2.order.giftCardMinor).toBe(158300);
    expect(o2.order.totalMinor).toBe(0);
    expect(o2.order.paymentStatus).toBe("paid");

    const updatedCard = db.select().from(giftCards).where(eq(giftCards.id, card.id)).get()!;
    expect(updatedCard.currentBalanceMinor).toBe(41700);
  });
});
