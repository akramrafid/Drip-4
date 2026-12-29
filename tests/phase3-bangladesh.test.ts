import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDbForTests, getDb } from "@/db";
import {
  notificationLogs,
  orders,
  paymentMethods,
  productVariants,
  storeSettings,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { checkSteadfastStatus, processSteadfastWebhook } from "@/lib/adapters/couriers";
import {
  analyzeSmsLength,
  retryFailedNotifications,
  sendNotificationEvent,
} from "@/lib/adapters/notifications";
import {
  createBkashPayment,
  executeOrQueryBkashPayment,
} from "@/lib/adapters/payments/bkash";
import {
  initiateSslcommerzSession,
  processSslcommerzIpn,
} from "@/lib/adapters/payments/sslcommerz";
import { authenticateUser } from "@/lib/domain/auth";
import {
  BD_DISTRICTS,
  BD_DIVISIONS,
  BD_UPAZILAS,
  DHAKA_CITY_THANAS,
  resolveShippingZoneCodeForAddress,
} from "@/lib/domain/bangladesh-locations";
import { listPublishedProducts } from "@/lib/domain/catalog-service";
import {
  blockPhoneNumber,
  confirmCodOrder,
  getPhoneOrderHistory,
  issueCodOtp,
  verifyCodOtp,
} from "@/lib/domain/cod-service";
import {
  getEnabledPaymentMethods,
  getOrderByNumberAndAccessKey,
  getOrderDetailById,
  placeOrder,
  quoteCheckout,
  updateOrderAdmin,
  verifyManualPaymentAdmin,
} from "@/lib/domain/orders-service";
import { isManualPaymentMethodReady } from "@/lib/domain/payments-config";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";
import { createReturnRequest } from "@/lib/domain/returns-service";

let tempDir: string;
let dbFile: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-phase3-"));
  dbFile = path.join(tempDir, "phase3.db");
  process.env.DATABASE_PATH = dbFile;
  process.env.DRIP4_OWNER_EMAIL = "owner@drip4.test";
  process.env.DRIP4_OWNER_PASSWORD = "OwnerPhase3Pass!2026";
  closeDbForTests();
  seedDatabase({
    ownerEmail: "owner@drip4.test",
    ownerPassword: "OwnerPhase3Pass!2026",
  });
});

afterEach(() => {
  closeDbForTests();
  delete process.env.DATABASE_PATH;
  delete process.env.SSLCOMMERZ_STORE_ID;
  delete process.env.SSLCOMMERZ_STORE_PASSWD;
  delete process.env.SSLCOMMERZ_SANDBOX;
  delete process.env.BKASH_APP_KEY;
  delete process.env.BKASH_APP_SECRET;
  delete process.env.BKASH_USERNAME;
  delete process.env.BKASH_PASSWORD;
  delete process.env.STEADFAST_API_KEY;
  delete process.env.STEADFAST_SECRET_KEY;
  delete process.env.STEADFAST_WEBHOOK_TOKEN;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("Phase 3 — Checkout, Payment, Delivery & Notifications for Bangladesh", () => {
  it("3.1 validates and normalizes 15 good and bad Bangladesh mobile numbers", () => {
    const cases: [string, string | null][] = [
      // Valid formats (8)
      ["01712345678", "01712345678"],
      ["+8801712345678", "01712345678"],
      ["8801812345678", "01812345678"],
      ["019 1234-5678", "01912345678"],
      ["+880 13-1234-5678", "01312345678"],
      ["০১৭১২৩৪৫৬৭৮", "01712345678"],
      ["+৮৮০১৮১২৩৪৫৬৭৮", "01812345678"],
      ["01612.345.678", "01612345678"],
      // Invalid formats (7)
      ["abcdefg", null],
      ["01212345678", null], // 012 prefix invalid
      ["01012345678", null], // 010 prefix invalid
      ["0171234567", null], // 10 digits
      ["017123456789", null], // 12 digits
      ["+14155552671", null], // US number
      ["", null],
    ];
    expect(cases).toHaveLength(15);
    for (const [raw, expected] of cases) {
      expect(normalizeBangladeshPhone(raw)).toBe(expected);
    }

    // Checkout server rejects invalid phone number
    const variant = listPublishedProducts()[0].variants[0];
    expect(() =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "Bad Phone",
        customerPhone: "abcdefg",
        shippingAddress: {
          recipientName: "Bad Phone",
          phone: "abcdefg",
          division: "Dhaka",
          district: "Dhaka",
          area: "Dhanmondi",
          streetAddress: "Road 4",
        },
        paymentMethodCode: "cod",
      }),
    ).toThrow(/11-digit Bangladesh mobile/i);
  });

  it("3.2 loads local Bangladesh geocode data and computes delivery fees strictly on the server", () => {
    expect(BD_DIVISIONS).toHaveLength(8);
    expect(BD_DISTRICTS).toHaveLength(64);
    expect(BD_UPAZILAS.length).toBeGreaterThanOrEqual(495);
    expect(DHAKA_CITY_THANAS).toHaveLength(19);

    // Location rules: 19 thanas + Dhaka aliases -> Inside Dhaka; Savar/Keraniganj/Chattogram -> Outside Dhaka
    expect(resolveShippingZoneCodeForAddress({ district: "Dhaka", area: "Dhanmondi" })).toBe("dhaka_metro");
    expect(resolveShippingZoneCodeForAddress({ district: "Dhaka", area: "Bashundhara R/A" })).toBe("dhaka_metro");
    expect(resolveShippingZoneCodeForAddress({ district: "Dhaka", area: "Savar" })).toBe("outside_dhaka");
    expect(resolveShippingZoneCodeForAddress({ district: "Dhaka", area: "Keraniganj" })).toBe("outside_dhaka");
    expect(resolveShippingZoneCodeForAddress({ district: "Chattogram", area: "Kotwali" })).toBe("outside_dhaka");
    expect(resolveShippingZoneCodeForAddress({ district: "Chattogram", area: "Kotwali", deliveryMode: "pickup" })).toBe("store_pickup");

    // Spoofing zone_dhaka_metro for a Chattogram address MUST charge Outside Dhaka (৳150 = 15000)
    const variant = listPublishedProducts()[0].variants[0];
    const quote = quoteCheckout({
      items: [{ variantId: variant.id, quantity: 1 }],
      shippingZoneId: "zone_dhaka_metro", // spoofed!
      shippingAddress: { district: "Chattogram", area: "Kotwali" },
    });
    expect(quote.resolvedShippingZone.code).toBe("outside_dhaka");
    expect(quote.totals.shippingMinor).toBe(15000);

    const placed = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Chattogram Buyer",
      customerPhone: "01812345678",
      shippingZoneId: "zone_dhaka_metro", // spoofed!
      shippingAddress: {
        recipientName: "Chattogram Buyer",
        phone: "01812345678",
        division: "Chattogram",
        district: "Chattogram",
        area: "Kotwali",
        streetAddress: "Agrabad C/A",
      },
      paymentMethodCode: "cod",
    });
    expect(placed.order.shippingMinor).toBe(15000);
    expect(placed.order.shippingMethodName).toMatch(/Outside Dhaka/i);
  });

  it("3.3 supports COD orders with empty email from checkout through confirmation, shipping, and delivery with SMS logs", async () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const variant = listPublishedProducts()[0].variants[0];

    const placed = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "No Email Shopper",
      customerEmail: "",
      customerPhone: "+880 1711-223344",
      shippingAddress: {
        recipientName: "No Email Shopper",
        phone: "01711223344",
        division: "Dhaka",
        district: "Dhaka",
        area: "Banani",
        streetAddress: "Road 11",
      },
      paymentMethodCode: "cod",
    });

    expect(placed.order.customerEmail).toBe("");
    expect(placed.order.customerPhone).toBe("01711223344");
    expect(placed.order.status).toBe("on_hold");

    confirmCodOrder({ orderId: placed.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "packing", actor: ownerActor });
    updateOrderAdmin({
      orderId: placed.order.id,
      fulfillmentStatus: "shipped",
      shipment: { courierName: "Steadfast", trackingNumber: "SF-3030" },
      actor: ownerActor,
    });
    updateOrderAdmin({
      orderId: placed.order.id,
      fulfillmentStatus: "delivered",
      paymentStatus: "paid",
      actor: ownerActor,
    });

    // Wait one tick for fire-and-forget notification writes to finish
    await new Promise((r) => setTimeout(r, 30));

    const smsLogs = db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.referenceId, placed.order.id))
      .all()
      .filter((l) => l.channel === "sms");

    const eventKeys = smsLogs.map((l) => l.eventKey);
    expect(eventKeys).toContain("order_placed");
    expect(eventKeys).toContain("order_confirmed");
    expect(eventKeys).toContain("order_shipped");
    expect(eventKeys).toContain("order_delivered");
    // Email logs should be 0 because customerEmail is empty
    const emailLogs = db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.referenceId, placed.order.id))
      .all()
      .filter((l) => l.channel === "email");
    expect(emailLogs).toHaveLength(0);
  });

  it("3.4 hides unconfigured manual bKash/Nagad, enforces number+type readiness, and supports Approve/Reject verification queue", async () => {
    const db = getDb();
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };

    // Out of the box, no shopper-visible payment method contains placeholder setup text
    const defaultEnabled = getEnabledPaymentMethods();
    expect(defaultEnabled.some((pm) => pm.code === "manual_bkash")).toBe(false);
    expect(defaultEnabled.some((pm) => pm.code === "manual_nagad")).toBe(false);
    for (const pm of defaultEnabled) {
      expect(pm.accountDetails ?? "").not.toMatch(/configure your|admin ->/i);
    }

    // Readiness rejects missing accountType or placeholder text
    expect(
      isManualPaymentMethodReady({
        code: "manual_bkash",
        accountDetails: "Configure your bKash number in Admin -> Settings",
        accountType: "payment",
      }),
    ).toBe(false);
    expect(
      isManualPaymentMethodReady({
        code: "manual_bkash",
        accountDetails: "01711111111",
        accountType: null,
      }),
    ).toBe(false);
    expect(
      isManualPaymentMethodReady({
        code: "manual_bkash",
        accountDetails: "01711111111",
        accountType: "payment",
      }),
    ).toBe(true);

    // Enable configured manual bKash
    db.update(paymentMethods)
      .set({ isEnabled: true, accountDetails: "01711111111", accountType: "payment" })
      .where(eq(paymentMethods.code, "manual_bkash"))
      .run();
    expect(getEnabledPaymentMethods().some((pm) => pm.code === "manual_bkash")).toBe(true);

    const variant = listPublishedProducts()[0].variants[0];
    const startStock = variant.stockQuantity;

    // Order A: Approve
    const orderA = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Manual Approve",
      customerPhone: "01722220001",
      shippingAddress: {
        recipientName: "Manual Approve",
        phone: "01722220001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Gulshan",
        streetAddress: "Road 71",
      },
      paymentMethodCode: "manual_bkash",
      paymentReference: "APPR1001",
      paymentSenderLast4: "0001",
    });
    expect(orderA.order.paymentSenderLast4).toBe("0001");
    expect(orderA.order.paymentStatus).toBe("pending_verification");

    const approved = verifyManualPaymentAdmin({
      orderId: orderA.order.id,
      decision: "approve",
      actor: ownerActor,
    });
    expect(approved.paymentStatus).toBe("paid");
    expect(approved.status).toBe("processing");

    // Order B: Reject -> cancels, restores stock, notifies buyer
    const orderB = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Manual Reject",
      customerPhone: "01722220002",
      shippingAddress: {
        recipientName: "Manual Reject",
        phone: "01722220002",
        division: "Dhaka",
        district: "Dhaka",
        area: "Gulshan",
        streetAddress: "Road 72",
      },
      paymentMethodCode: "manual_bkash",
      paymentReference: "REJ2002",
      paymentSenderLast4: "0002",
    });
    const rejected = verifyManualPaymentAdmin({
      orderId: orderB.order.id,
      decision: "reject",
      note: "No matching SMS in merchant inbox",
      actor: ownerActor,
    });
    expect(rejected.status).toBe("cancelled");
    expect(rejected.paymentStatus).toBe("failed");
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(
      startStock - 1, // Only Order A remains deducted
    );
    await new Promise((r) => setTimeout(r, 30));
    const rejLogs = db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.referenceId, orderB.order.id))
      .all();
    expect(rejLogs.some((l) => l.eventKey === "payment_rejected")).toBe(true);
  });

  it("3.5 handles SSLCommerz sandbox paid, duplicate IPN, wrong amount, risk_level=1 hold, failed/cancelled, and late payment on cancelled order", async () => {
    process.env.SSLCOMMERZ_STORE_ID = "testbox";
    process.env.SSLCOMMERZ_STORE_PASSWD = "qwerty";
    process.env.SSLCOMMERZ_SANDBOX = "true";

    const db = getDb();
    db.update(paymentMethods)
      .set({ isEnabled: true })
      .where(eq(paymentMethods.code, "sslcommerz"))
      .run();

    const variant = listPublishedProducts()[0].variants[0];
    const startStock = variant.stockQuantity;

    // Require email for SSLCommerz
    expect(() =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "SSL No Email",
        customerEmail: "",
        customerPhone: "01733330000",
        shippingAddress: {
          recipientName: "SSL No Email",
          phone: "01733330000",
          division: "Dhaka",
          district: "Dhaka",
          area: "Banani",
          streetAddress: "Road 2",
        },
        paymentMethodCode: "sslcommerz",
      }),
    ).toThrow(/email/i);

    const makeSslOrder = (phone: string, email: string) =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "SSL Shopper",
        customerEmail: email,
        customerPhone: phone,
        shippingAddress: {
          recipientName: "SSL Shopper",
          phone,
          division: "Dhaka",
          district: "Dhaka",
          area: "Banani",
          streetAddress: "Road 2",
        },
        paymentMethodCode: "sslcommerz",
      });

    const mockSessionFetch = async () =>
      new Response(
        JSON.stringify({
          status: "SUCCESS",
          sessionkey: `SK_${Math.random().toString(36).slice(2)}`,
          GatewayPageURL: "https://sandbox.sslcommerz.com/gw/pay/123",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    // 1. Paid + Duplicate IPN
    const oPaid = makeSslOrder("01733330001", "ssl1@example.com");
    const sess1 = await initiateSslcommerzSession({
      orderId: oPaid.order.id,
      siteUrl: "https://drip4.store",
      accessKey: oPaid.accessKey,
      fetchImpl: mockSessionFetch,
    });
    const resPaid = await processSslcommerzIpn({
      formData: { tran_id: sess1.tranId, val_id: "VAL001", status: "VALID" },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: "VALID",
            tran_id: sess1.tranId,
            val_id: "VAL001",
            amount: (oPaid.order.totalMinor / 100).toFixed(2),
            currency: "BDT",
            risk_level: "0",
            bank_tran_id: "BANK_001",
          }),
          { status: 200 },
        ),
    });
    expect(resPaid.outcome).toBe("paid");
    expect(getOrderDetailById(oPaid.order.id)!.paymentStatus).toBe("paid");
    expect(getOrderDetailById(oPaid.order.id)!.status).toBe("processing");

    // Repeated IPN returns duplicate safely
    const resDup = await processSslcommerzIpn({
      formData: { tran_id: sess1.tranId, val_id: "VAL001", status: "VALID" },
    });
    expect(resDup.outcome).toBe("duplicate");

    // 2. Wrong amount -> mismatch (stays unpaid)
    const oWrong = makeSslOrder("01733330002", "ssl2@example.com");
    const sess2 = await initiateSslcommerzSession({
      orderId: oWrong.order.id,
      siteUrl: "https://drip4.store",
      fetchImpl: mockSessionFetch,
    });
    const resWrong = await processSslcommerzIpn({
      formData: { tran_id: sess2.tranId, val_id: "VAL002", status: "VALID" },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: "VALID",
            tran_id: sess2.tranId,
            val_id: "VAL002",
            amount: "10.00", // tampered!
            currency: "BDT",
            risk_level: "0",
          }),
          { status: 200 },
        ),
    });
    expect(resWrong.outcome).toBe("mismatch");
    expect(getOrderDetailById(oWrong.order.id)!.paymentStatus).toBe("unpaid");

    // 3. risk_level=1 -> holds order for manual review
    const oRisk = makeSslOrder("01733330003", "ssl3@example.com");
    const sess3 = await initiateSslcommerzSession({
      orderId: oRisk.order.id,
      siteUrl: "https://drip4.store",
      fetchImpl: mockSessionFetch,
    });
    const resRisk = await processSslcommerzIpn({
      formData: { tran_id: sess3.tranId, val_id: "VAL003", status: "VALID" },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: "VALID",
            tran_id: sess3.tranId,
            val_id: "VAL003",
            amount: (oRisk.order.totalMinor / 100).toFixed(2),
            currency: "BDT",
            risk_level: "1",
          }),
          { status: 200 },
        ),
    });
    expect(resRisk.outcome).toBe("risk_hold");
    expect(getOrderDetailById(oRisk.order.id)!.status).toBe("on_hold");

    // 4. Failed / Cancelled restores stock
    const oFail = makeSslOrder("01733330004", "ssl4@example.com");
    const sess4 = await initiateSslcommerzSession({
      orderId: oFail.order.id,
      siteUrl: "https://drip4.store",
      fetchImpl: mockSessionFetch,
    });
    const resFail = await processSslcommerzIpn({
      formData: { tran_id: sess4.tranId, status: "FAILED" },
    });
    expect(resFail.outcome).toBe("failed");
    expect(getOrderDetailById(oFail.order.id)!.status).toBe("failed");

    // 5. Late money on already cancelled order -> sets needsRefundReview without re-opening!
    const oLate = makeSslOrder("01733330005", "ssl5@example.com");
    const sess5 = await initiateSslcommerzSession({
      orderId: oLate.order.id,
      siteUrl: "https://drip4.store",
      fetchImpl: mockSessionFetch,
    });
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    updateOrderAdmin({
      orderId: oLate.order.id,
      status: "cancelled",
      actor: { id: owner.id, email: owner.email, role: owner.role },
    });
    const resLate = await processSslcommerzIpn({
      formData: { tran_id: sess5.tranId, val_id: "VAL005", status: "VALID" },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: "VALID",
            tran_id: sess5.tranId,
            val_id: "VAL005",
            amount: (oLate.order.totalMinor / 100).toFixed(2),
            currency: "BDT",
            risk_level: "0",
          }),
          { status: 200 },
        ),
    });
    expect(resLate.outcome).toBe("late_payment_refund_needed");
    const afterLate = getOrderDetailById(oLate.order.id)!;
    expect(afterLate.status).toBe("cancelled"); // MUST NOT re-open!
    expect(afterLate.needsRefundReview).toBe(true);
    // Stock check: oFail and oLate restored stock; oPaid, oWrong, oRisk hold 3 total
    expect(db.select().from(productVariants).where(eq(productVariants.id, variant.id)).get()!.stockQuantity).toBe(
      startStock - 3,
    );
  });

  it("3.6 handles bKash tokenized paid, cancelled, and execute-timeout -> query fallback", async () => {
    process.env.BKASH_APP_KEY = "bk-key";
    process.env.BKASH_APP_SECRET = "bk-secret";
    process.env.BKASH_USERNAME = "bk-user";
    process.env.BKASH_PASSWORD = "bk-pass";

    const variant = listPublishedProducts()[0].variants[0];
    const o1 = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "bKash Timeout Buyer",
      customerPhone: "01744440001",
      shippingAddress: {
        recipientName: "bKash Timeout Buyer",
        phone: "01744440001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Uttara",
        streetAddress: "Sector 7",
      },
      paymentMethodCode: "cod",
    });

    const created = await createBkashPayment({
      orderId: o1.order.id,
      callbackUrl: "https://drip4.store/api/payments/bkash/callback",
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes("/token/grant")) {
          return new Response(JSON.stringify({ id_token: "tok-123" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ paymentID: "PAY_TIMEOUT_1", bkashURL: "https://sandbox.bka.sh/pay/1" }),
          { status: 200 },
        );
      },
    });
    expect(created.paymentId).toBe("PAY_TIMEOUT_1");

    // Simulate execute throwing timeout -> adapter MUST call /payment/status query and resolve as paid!
    let queryCalled = false;
    const execResult = await executeOrQueryBkashPayment({
      paymentId: created.paymentId,
      callbackStatus: "success",
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes("/token/grant")) {
          return new Response(JSON.stringify({ id_token: "tok-123" }), { status: 200 });
        }
        if (u.includes("/execute")) {
          throw new Error("ETIMEDOUT");
        }
        if (u.includes("/payment/status")) {
          queryCalled = true;
          return new Response(
            JSON.stringify({
              transactionStatus: "Completed",
              trxID: "BK_QUERY_777",
              amount: (o1.order.totalMinor / 100).toFixed(2),
            }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 404 });
      },
    });
    expect(queryCalled).toBe(true);
    expect(execResult.outcome).toBe("paid");
    expect(execResult.trxId).toBe("BK_QUERY_777");
    expect(getOrderDetailById(o1.order.id)!.paymentStatus).toBe("paid");
  });

  it("3.7 enforces COD confirmation, SMS OTP, open COD limit, phone history, and polite blocked-phone message", async () => {
    const db = getDb();
    db.update(storeSettings)
      .set({ value: "01799000999" })
      .where(eq(storeSettings.key, "support_phone"))
      .run();

    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const variant = listPublishedProducts()[0].variants[0];

    const codOrder = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "COD Risk Buyer",
      customerPhone: "01755550001",
      shippingAddress: {
        recipientName: "COD Risk Buyer",
        phone: "01755550001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Mirpur",
        streetAddress: "Section 10",
      },
      paymentMethodCode: "cod",
    });

    // Unconfirmed COD starts in on_hold and CANNOT be packed
    expect(codOrder.order.status).toBe("on_hold");
    expect(() =>
      updateOrderAdmin({
        orderId: codOrder.order.id,
        fulfillmentStatus: "packing",
        actor: ownerActor,
      }),
    ).toThrow(/not allowed/i);

    // Shopper confirms via 6-digit SMS OTP
    const otp = await issueCodOtp(codOrder.order.id);
    expect(otp.devCode).toMatch(/^\d{6}$/);
    const verified = verifyCodOtp({ orderId: codOrder.order.id, code: otp.devCode! });
    expect(verified.order.status).toBe("processing");

    // Phone history tracks open COD order accurately
    const hist = getPhoneOrderHistory("01755550001");
    expect(hist.total).toBe(1);
    expect(hist.openCod).toBe(1);

    // Block the phone number -> next COD order is politely rejected with support phone!
    blockPhoneNumber({
      phone: "01755550001",
      reason: "Refused previous parcel",
      actor: ownerActor,
    });
    expect(() =>
      placeOrder({
        items: [{ variantId: variant.id, quantity: 1 }],
        customerName: "COD Risk Buyer",
        customerPhone: "01755550001",
        shippingAddress: {
          recipientName: "COD Risk Buyer",
          phone: "01755550001",
          division: "Dhaka",
          district: "Dhaka",
          area: "Mirpur",
          streetAddress: "Section 10",
        },
        paymentMethodCode: "cod",
      }),
    ).toThrow(/01799000999/);
  });

  it("3.8 syncs Steadfast status & webhook to delivered without falsely marking COD paid", async () => {
    process.env.STEADFAST_API_KEY = "sf-k";
    process.env.STEADFAST_SECRET_KEY = "sf-s";
    process.env.STEADFAST_WEBHOOK_TOKEN = "sf-hook-secret";

    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const variant = listPublishedProducts()[0].variants[0];

    const codOrder = placeOrder({
      items: [{ variantId: variant.id, quantity: 1 }],
      customerName: "Steadfast Buyer",
      customerPhone: "01766660001",
      shippingAddress: {
        recipientName: "Steadfast Buyer",
        phone: "01766660001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Road 9/A",
      },
      paymentMethodCode: "cod",
    });
    confirmCodOrder({ orderId: codOrder.order.id, confirmedBy: "staff:owner", actor: ownerActor });

    // Unauthorized webhook token rejected
    expect(() =>
      processSteadfastWebhook({
        payload: { invoice: codOrder.order.orderNumber, status: "delivered" },
        bearerToken: "Bearer wrong-token",
      }),
    ).toThrow(/Unauthorized/i);

    // Status poll sets deliveredAt & fulfillmentStatus="delivered", keeping COD unpaid until settled!
    const statusRes = await checkSteadfastStatus({
      orderId: codOrder.order.id,
      fetchImpl: async () =>
        new Response(JSON.stringify({ delivery_status: "delivered" }), { status: 200 }),
    });
    expect(statusRes.mappedFulfillmentStatus).toBe("delivered");
    const after = getOrderDetailById(codOrder.order.id)!;
    expect(after.fulfillmentStatus).toBe("delivered");
    expect(after.deliveredAt).toBeTruthy();
    expect(after.paymentStatus).toBe("unpaid"); // COD MUST NOT be marked paid automatically!
  });

  it("3.9 verifies private order confirmation key (constant-time) and allows guest return/exchange after delivery", () => {
    const owner = authenticateUser("owner@drip4.test", "OwnerPhase3Pass!2026");
    const ownerActor = { id: owner.id, email: owner.email, role: owner.role };
    const product = listPublishedProducts()[0];
    const placed = placeOrder({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      customerName: "Private Link Guest",
      customerPhone: "01777770001",
      shippingAddress: {
        recipientName: "Private Link Guest",
        phone: "01777770001",
        division: "Dhaka",
        district: "Dhaka",
        area: "Uttara",
        streetAddress: "Sector 4",
      },
      paymentMethodCode: "cod",
    });

    expect(placed.accessKey).toBeTruthy();
    expect(getOrderByNumberAndAccessKey(placed.order.orderNumber, placed.accessKey)).not.toBeNull();
    expect(getOrderByNumberAndAccessKey(placed.order.orderNumber, "wrong-key-1234567890")).toBeNull();
    expect(getOrderByNumberAndAccessKey(placed.order.orderNumber, null)).toBeNull();

    // Deliver the order and submit guest exchange request via private confirmation order id
    confirmCodOrder({ orderId: placed.order.id, confirmedBy: "staff:owner", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "packing", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "shipped", actor: ownerActor });
    updateOrderAdmin({ orderId: placed.order.id, fulfillmentStatus: "delivered", actor: ownerActor });

    const req = createReturnRequest({
      orderId: placed.order.id,
      customerEmail: "",
      type: "exchange",
      reason: "Need size L instead of S",
      items: [{ orderItemId: placed.order.items[0].id, quantity: 1, exchangeSize: "L" }],
      allowGuest: true,
    });
    expect(req.status).toBe("requested");
    expect(req.type).toBe("exchange");
  });

  it("3.10 enforces SMS GSM-7 vs Unicode length warnings and retries failed notifications automatically up to 3 times", async () => {
    const gsm = analyzeSmsLength("DRIP 4: Order D4-123456 confirmed. Total Tk 1,850.");
    expect(gsm.encoding).toBe("gsm7");
    expect(gsm.segments).toBe(1);
    expect(gsm.exceedsSingleSegment).toBe(false);

    const unicodeLong = analyzeSmsLength(
      "DRIP 4: আপনার অর্ডার D4-123456 কনফার্ম হয়েছে। মোট ৳1,850। ট্র্যাক করুন: https://drip4.store/orders/D4-123456",
    );
    expect(unicodeLong.encoding).toBe("ucs2");
    expect(unicodeLong.singleLimit).toBe(70);
    expect(unicodeLong.exceedsSingleSegment).toBe(true);
    expect(unicodeLong.warning).toMatch(/Unicode/i);

    // Failed notification schedules automatic retry and stops after 3 total attempts
    const sent = await sendNotificationEvent({
      eventKey: "order_confirmed",
      channel: "sms",
      recipient: "01788880001",
      variables: { customerName: "Retry Test", orderNumber: "D4-RETRY1" },
      forceFailForTest: true,
    });
    expect(sent.log?.status).toBe("failed");
    expect(sent.log?.attempts).toBe(1);
    expect(sent.log?.nextRetryAt).toBeTruthy();

    // Retry #2 (still failing) -> attempts=2, still has nextRetryAt
    const future1 = new Date(Date.now() + 60 * 60 * 1000);
    const batch1 = await retryFailedNotifications({ now: future1, forceFailForTest: true });
    expect(batch1).toHaveLength(1);
    expect(batch1[0].attempts).toBe(2);
    expect(batch1[0].nextRetryAt).toBeTruthy();

    // Retry #3 (succeeds locally) -> attempts=3, status logged_local, nextRetryAt null
    const future2 = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const batch2 = await retryFailedNotifications({ now: future2 });
    expect(batch2).toHaveLength(1);
    expect(batch2[0].attempts).toBe(3);
    expect(batch2[0].status).toBe("logged_local");
    expect(batch2[0].nextRetryAt).toBeNull();
  });
});
