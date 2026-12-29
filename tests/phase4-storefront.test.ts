import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDbForTests, getDb } from "@/db";
import { productVariants, stockAlerts } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { authenticateUser } from "@/lib/domain/auth";
import {
  getVisibleCategoryBySlug,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { confirmCodOrder } from "@/lib/domain/cod-service";
import {
  cancelOrderByShopper,
  getOrderDetailById,
  placeOrder,
  updateOrderAdmin,
} from "@/lib/domain/orders-service";
import { registerStockAlert } from "@/lib/domain/stock-alerts-service";

let tempDir: string;
let dbFile: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-phase4-"));
  dbFile = path.join(tempDir, "phase4.db");
  process.env.DATABASE_PATH = dbFile;
  process.env.DRIP4_OWNER_EMAIL = "owner@drip4.test";
  process.env.DRIP4_OWNER_PASSWORD = "OwnerPhase4Pass!2026";
  closeDbForTests();
  seedDatabase({
    ownerEmail: "owner@drip4.test",
    ownerPassword: "OwnerPhase4Pass!2026",
  });
});

afterEach(() => {
  closeDbForTests();
  delete process.env.DATABASE_PATH;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("Phase 4 — Storefront catalog metadata, stock alerts & shopper self-cancel", () => {
  it("4B & 4C populates real variant colours, style groups, and category intros/images", () => {
    const products = listPublishedProducts();
    expect(products).toHaveLength(6);

    for (const p of products) {
      for (const v of p.variants) {
        expect(v.color).not.toBe("Standard");
        expect(v.color).not.toBe("Default");
      }
    }

    const blackSleeve = products.find((p) => p.slug === "black-full-sleeve")!;
    const whiteSleeve = products.find((p) => p.slug === "white-full-sleeve")!;
    expect(blackSleeve.styleGroup).toBe("adrenaline-full-sleeve");
    expect(whiteSleeve.styleGroup).toBe("adrenaline-full-sleeve");
    expect(blackSleeve.variants[0].color).toBe("Black");
    expect(whiteSleeve.variants[0].color).toBe("Off-white");

    const hoodies = getVisibleCategoryBySlug("hoodies")!;
    expect(hoodies.intro).toMatch(/Streetwear hoodies from Sylhet/i);
    expect(hoodies.imageUrl).toBe("/lookbook/chocolate-hoodie-back.jpeg");
  });

  it("4C validates consent & contact and saves back-in-stock alerts", () => {
    const db = getDb();
    const product = listPublishedProducts()[0];
    const variant = product.variants[0];

    expect(() =>
      registerStockAlert({
        productId: product.id,
        variantId: variant.id,
        contact: "01712345678",
        consent: false,
      }),
    ).toThrow(/permission/i);

    expect(() =>
      registerStockAlert({
        productId: product.id,
        variantId: variant.id,
        contact: "not-a-phone-or-email",
        consent: true,
      }),
    ).toThrow(/valid 11-digit/i);

    const saved = registerStockAlert({
      productId: product.id,
      variantId: variant.id,
      contact: "+880 1712-345678",
      consent: true,
    });
    expect(saved.channel).toBe("sms");
    expect(saved.contact).toBe("01712345678");
    expect(db.select().from(stockAlerts).all()).toHaveLength(1);
  });

  it("4D & 4E records termsAcceptedAt and lets shoppers cancel before packing (refusing after packing)", () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase4Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const variant = listPublishedProducts()[0].variants[0];
    const startStock = variant.stockQuantity;

    // Order 1: Self-cancel while unfulfilled restores stock cleanly
    const o1 = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Guest Cancel",
      customerPhone: "01711223344",
      shippingAddress: {
        recipientName: "Guest Cancel",
        phone: "01711223344",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Road 4",
      },
      paymentMethodCode: "cod",
    });
    expect(o1.order.termsAcceptedAt).toBeTruthy();

    const cancelled = cancelOrderByShopper({ orderId: o1.order.id, reason: "Changed mind" });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.fulfillmentStatus).toBe("cancelled");
    expect(
      db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!
        .stockQuantity,
    ).toBe(startStock);

    // Order 2: Once confirmed and packing has begun, shopper self-cancel is refused
    const o2 = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Packing Order",
      customerPhone: "01711223345",
      shippingAddress: {
        recipientName: "Packing Order",
        phone: "01711223345",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Road 5",
      },
      paymentMethodCode: "cod",
    });
    confirmCodOrder({ orderId: o2.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: o2.order.id, fulfillmentStatus: "packing", actor: ownerActor });

    expect(() => cancelOrderByShopper({ orderId: o2.order.id })).toThrow(/already being packed/i);
    expect(getOrderDetailById(o2.order.id)!.status).toBe("processing");
  });
});
