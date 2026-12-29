import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { orderEvents, orders, paymentAttempts, paymentSessions } from "@/db/schema";
import { redactSensitiveData } from "@/lib/domain/audit";
import { formatTkMinor } from "@/lib/domain/money";
import {
  maybeAwardOrderLoyaltyPointsWithinTx,
  restoreOrderStockWithinTx,
  reverseOrderBenefitsWithinTx,
} from "@/lib/domain/order-benefits";
import { sendOrderLifecycleNotification } from "@/lib/adapters/notifications";
import { PaymentError } from "./index";

export interface SslcommerzConfig {
  storeId: string;
  storePasswd: string;
  sandbox: boolean;
}

export function getSslcommerzConfig(): SslcommerzConfig | null {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
  const storePasswd = process.env.SSLCOMMERZ_STORE_PASSWD?.trim();
  if (!storeId || !storePasswd) return null;
  return {
    storeId,
    storePasswd,
    sandbox: process.env.SSLCOMMERZ_SANDBOX !== "false",
  };
}

function getSslcommerzBaseUrl(sandbox: boolean): string {
  return sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com";
}

/**
 * Task 3.5 Step 1 & 2: Initiates an official SSLCommerz v4 hosted checkout session from the server,
 * creating a unique `tran_id` per try and persisting `sessionkey` in `payment_sessions`.
 */
export async function initiateSslcommerzSession(params: {
  orderId: string;
  siteUrl: string;
  accessKey?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{
  sessionId: string;
  tranId: string;
  sessionKey: string;
  gatewayUrl: string;
}> {
  const cfg = getSslcommerzConfig();
  if (!cfg) {
    throw new PaymentError(
      "SSLCommerz credentials (SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD) are not configured.",
      503,
    );
  }

  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new PaymentError("Order not found.", 404);
  if (!order.customerEmail?.trim()) {
    throw new PaymentError("An email address is required to pay via SSLCommerz.", 400);
  }
  if (order.totalMinor <= 0) {
    throw new PaymentError("No payable balance remains on this order.", 400);
  }

  let addr: {
    streetAddress?: string;
    area?: string;
    district?: string;
    postalCode?: string;
  } = {};
  try {
    addr = JSON.parse(order.shippingAddressJson);
  } catch {
    addr = {};
  }

  const tranId = `${order.orderNumber}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const base = params.siteUrl.replace(/\/$/, "");
  const keyParam = params.accessKey ? `&key=${encodeURIComponent(params.accessKey)}` : "";
  const callbackBase = `${base}/api/payments/sslcommerz/callback?order=${encodeURIComponent(order.orderNumber)}${keyParam}`;

  const form = new URLSearchParams({
    store_id: cfg.storeId,
    store_passwd: cfg.storePasswd,
    total_amount: (order.totalMinor / 100).toFixed(2),
    currency: "BDT",
    tran_id: tranId,
    success_url: `${callbackBase}&result=success`,
    fail_url: `${callbackBase}&result=fail`,
    cancel_url: `${callbackBase}&result=cancel`,
    ipn_url: `${base}/api/payments/sslcommerz/ipn`,
    shipping_method: order.shippingMethodName.slice(0, 50),
    product_name: `DRIP 4 Order ${order.orderNumber}`,
    product_category: "Streetwear",
    product_profile: "physical-goods",
    cus_name: order.customerName.slice(0, 50),
    cus_email: order.customerEmail.trim(),
    cus_add1: (addr.streetAddress || "Dhaka").slice(0, 50),
    cus_city: (addr.district || "Dhaka").slice(0, 50),
    cus_postcode: (addr.postalCode || "1200").slice(0, 20),
    cus_country: "Bangladesh",
    cus_phone: order.customerPhone,
    ship_name: order.customerName.slice(0, 50),
    ship_add1: (addr.streetAddress || "Dhaka").slice(0, 50),
    ship_city: (addr.district || "Dhaka").slice(0, 50),
    ship_postcode: (addr.postalCode || "1200").slice(0, 20),
    ship_country: "Bangladesh",
  });

  const doFetch = params.fetchImpl ?? fetch;
  const endpoint = `${getSslcommerzBaseUrl(cfg.sandbox)}/gwprocess/v4/api.php`;
  const res = await doFetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new PaymentError(`SSLCommerz session API error (HTTP ${res.status}).`, 502);
  }

  const data = (await res.json()) as {
    status?: string;
    failedreason?: string;
    sessionkey?: string;
    GatewayPageURL?: string;
  };
  if (data.status !== "SUCCESS" || !data.GatewayPageURL || !data.sessionkey) {
    throw new PaymentError(
      data.failedreason || "SSLCommerz could not start a payment session.",
      502,
    );
  }

  const now = new Date().toISOString();
  const sessionId = crypto.randomUUID();
  db.insert(paymentSessions)
    .values({
      id: sessionId,
      orderId: order.id,
      provider: "sslcommerz",
      tranId,
      sessionKey: data.sessionkey,
      gatewayUrl: data.GatewayPageURL,
      amountMinor: order.totalMinor,
      status: "initiated",
      valId: null,
      riskLevel: null,
      rawSummaryJson: JSON.stringify(redactSensitiveData({ status: data.status })),
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    sessionId,
    tranId,
    sessionKey: data.sessionkey,
    gatewayUrl: data.GatewayPageURL,
  };
}

/**
 * Task 3.5 Steps 3–7: Handles SSLCommerz form-POST IPN by calling the official Order Validation API.
 * Trusts ONLY the server-to-server validation response:
 *  - Duplicate IPNs are handled idempotently
 *  - Checks status VALID/VALIDATED, matching tran_id, matching BDT amount, risk_level === 0
 *  - risk_level === 1 holds order for manual review
 *  - Late payment on a cancelled order sets `needsRefundReview = true` without re-opening
 *  - FAILED / CANCELLED restores stock and reverses benefits
 */
export async function processSslcommerzIpn(params: {
  formData: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<{
  outcome:
    | "paid"
    | "risk_hold"
    | "failed"
    | "cancelled"
    | "late_payment_refund_needed"
    | "duplicate"
    | "mismatch";
  orderId: string;
}> {
  const cfg = getSslcommerzConfig();
  if (!cfg) {
    throw new PaymentError("SSLCommerz is not configured.", 503);
  }

  const tranId = (params.formData.tran_id || "").trim();
  const valId = (params.formData.val_id || "").trim();
  const rawStatus = (params.formData.status || "").trim().toUpperCase();

  if (!tranId) {
    throw new PaymentError("Missing tran_id in SSLCommerz IPN.", 400);
  }

  const db = getDb();
  const session = db
    .select()
    .from(paymentSessions)
    .where(eq(paymentSessions.tranId, tranId))
    .get();
  if (!session) {
    throw new PaymentError(`Unknown SSLCommerz transaction "${tranId}".`, 404);
  }

  // Handle duplicate IPN safely
  if (
    session.status === "validated" ||
    session.status === "risk_hold" ||
    session.status === "late_payment_refund_needed"
  ) {
    return { outcome: "duplicate", orderId: session.orderId };
  }

  const sqlite = getSqlite();

  // Explicit FAILED or CANCELLED notifications (no val_id needed)
  if (rawStatus === "FAILED" || rawStatus === "CANCELLED") {
    const outcome = rawStatus === "FAILED" ? "failed" : "cancelled";
    sqlite.transaction(() => {
      const order = db.select().from(orders).where(eq(orders.id, session.orderId)).get();
      if (!order) return;
      const now = new Date().toISOString();

      db.update(paymentSessions)
        .set({
          status: outcome,
          rawSummaryJson: JSON.stringify(redactSensitiveData(params.formData)),
          updatedAt: now,
        })
        .where(eq(paymentSessions.id, session.id))
        .run();

      if (order.paymentStatus !== "paid") {
        restoreOrderStockWithinTx(db, {
          orderId: order.id,
          reason: "order_failed_restock",
          actorUserId: null,
          note: `SSLCommerz ${outcome} (${tranId})`,
        });
        reverseOrderBenefitsWithinTx(db, {
          orderId: order.id,
          reason: `sslcommerz_${outcome}`,
          actorUserId: null,
        });
        db.update(orders)
          .set({
            status: outcome === "failed" ? "failed" : "cancelled",
            paymentStatus: "failed",
            fulfillmentStatus: "cancelled",
            updatedAt: now,
          })
          .where(eq(orders.id, order.id))
          .run();

        db.insert(orderEvents)
          .values({
            id: crypto.randomUUID(),
            orderId: order.id,
            type: "payment_change",
            message: `SSLCommerz payment ${outcome} (${tranId}). Stock restored.`,
            visibleToCustomer: true,
            actorUserId: null,
            createdAt: now,
          })
          .run();
      }
    }).immediate();

    return { outcome, orderId: session.orderId };
  }

  if (!valId) {
    throw new PaymentError("Missing val_id for SSLCommerz validation.", 400);
  }

  // Call official SSLCommerz Order Validation API — never trust raw IPN alone
  const doFetch = params.fetchImpl ?? fetch;
  const validatorUrl =
    `${getSslcommerzBaseUrl(cfg.sandbox)}/validator/api/validationserverAPI.php` +
    `?val_id=${encodeURIComponent(valId)}` +
    `&store_id=${encodeURIComponent(cfg.storeId)}` +
    `&store_passwd=${encodeURIComponent(cfg.storePasswd)}` +
    `&format=json`;

  const valRes = await doFetch(validatorUrl, {
    method: "GET",
    signal: AbortSignal.timeout(10000),
  });
  if (!valRes.ok) {
    throw new PaymentError(`SSLCommerz validation API error (HTTP ${valRes.status}).`, 502);
  }

  const validated = (await valRes.json()) as {
    status?: string;
    tran_id?: string;
    val_id?: string;
    amount?: string;
    currency?: string;
    currency_type?: string;
    risk_level?: string | number;
    bank_tran_id?: string;
  };

  const validStatus = validated.status === "VALID" || validated.status === "VALIDATED";
  const validatedMinor = Math.round(Number(validated.amount ?? 0) * 100);
  const validatedCurrency = (validated.currency || validated.currency_type || "BDT").toUpperCase();
  const riskLevel = Number(validated.risk_level ?? 0);

  const txResult = sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, session.orderId)).get();
    if (!order) throw new PaymentError("Order not found.", 404);
    const currentSession = db
      .select()
      .from(paymentSessions)
      .where(eq(paymentSessions.id, session.id))
      .get()!;
    if (
      currentSession.status === "validated" ||
      currentSession.status === "risk_hold" ||
      currentSession.status === "late_payment_refund_needed"
    ) {
      return { outcome: "duplicate" as const, orderId: order.id };
    }

    const now = new Date().toISOString();

    if (
      !validStatus ||
      validated.tran_id !== tranId ||
      validatedCurrency !== "BDT" ||
      validatedMinor !== order.totalMinor
    ) {
      db.update(paymentSessions)
        .set({
          status: "failed",
          valId,
          riskLevel,
          rawSummaryJson: JSON.stringify(redactSensitiveData(validated)),
          updatedAt: now,
        })
        .where(eq(paymentSessions.id, session.id))
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: order.id,
          type: "payment_change",
          message: `SSLCommerz validation mismatch for ${tranId} (status=${validated.status ?? "unknown"}, amount=${validated.amount ?? "?"}, currency=${validatedCurrency}).`,
          visibleToCustomer: false,
          actorUserId: null,
          createdAt: now,
        })
        .run();

      return { outcome: "mismatch" as const, orderId: order.id };
    }

    db.insert(paymentAttempts)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        provider: "sslcommerz",
        providerEventId: valId,
        amountMinor: validatedMinor,
        status: riskLevel === 0 ? "succeeded" : "pending",
        redactedPayloadJson: JSON.stringify(redactSensitiveData(validated)),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    // Task 3.5 Rule 6: Late money arriving for an already cancelled/failed order MUST NOT re-open it
    if (order.status === "cancelled" || order.status === "failed") {
      db.update(paymentSessions)
        .set({
          status: "late_payment_refund_needed",
          valId,
          riskLevel,
          rawSummaryJson: JSON.stringify(redactSensitiveData(validated)),
          updatedAt: now,
        })
        .where(eq(paymentSessions.id, session.id))
        .run();

      db.update(orders)
        .set({
          needsRefundReview: true,
          paymentReference: validated.bank_tran_id || valId,
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: order.id,
          type: "payment_change",
          message: `Refund needed: late SSLCommerz payment (${tranId}) arrived after order was ${order.status}. Order was NOT re-opened.`,
          visibleToCustomer: false,
          actorUserId: null,
          createdAt: now,
        })
        .run();

      return { outcome: "late_payment_refund_needed" as const, orderId: order.id };
    }

    // Task 3.5 Rule 4: risk_level === 1 holds order for manual staff check
    if (riskLevel >= 1) {
      db.update(paymentSessions)
        .set({
          status: "risk_hold",
          valId,
          riskLevel,
          rawSummaryJson: JSON.stringify(redactSensitiveData(validated)),
          updatedAt: now,
        })
        .where(eq(paymentSessions.id, session.id))
        .run();

      db.update(orders)
        .set({
          status: "on_hold",
          paymentStatus: "pending_verification",
          paymentReference: validated.bank_tran_id || valId,
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .run();

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: order.id,
          type: "payment_change",
          message: `SSLCommerz flagged transaction ${tranId} with risk_level=${riskLevel}. Placed on hold for manual review.`,
          visibleToCustomer: false,
          actorUserId: null,
          createdAt: now,
        })
        .run();

      return { outcome: "risk_hold" as const, orderId: order.id };
    }

    // Clean verified payment
    db.update(paymentSessions)
      .set({
        status: "validated",
        valId,
        riskLevel: 0,
        rawSummaryJson: JSON.stringify(redactSensitiveData(validated)),
        updatedAt: now,
      })
      .where(eq(paymentSessions.id, session.id))
      .run();

    db.update(orders)
      .set({
        status:
          order.status === "pending_payment" || order.status === "on_hold"
            ? "processing"
            : order.status,
        paymentStatus: "paid",
        paymentReference: validated.bank_tran_id || valId,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();

    maybeAwardOrderLoyaltyPointsWithinTx(db, order.id);

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        type: "payment_change",
        message: `SSLCommerz payment validated (${tranId}). Order confirmed.`,
        visibleToCustomer: true,
        actorUserId: null,
        createdAt: now,
      })
      .run();

    return { outcome: "paid" as const, orderId: order.id };
  }).immediate();

  if (txResult.outcome === "paid") {
    const paidOrder = db.select().from(orders).where(eq(orders.id, txResult.orderId)).get();
    if (paidOrder) {
      void sendOrderLifecycleNotification({
        eventKey: "payment_confirmed",
        customerPhone: paidOrder.customerPhone,
        customerEmail: paidOrder.customerEmail,
        orderId: paidOrder.id,
        variables: {
          customerName: paidOrder.customerName,
          orderNumber: paidOrder.orderNumber,
          totalFormatted: formatTkMinor(paidOrder.totalMinor),
        },
      });
    }
  }

  return txResult;
}
