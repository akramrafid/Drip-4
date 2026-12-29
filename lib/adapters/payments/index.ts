import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { orderEvents, orders, paymentAttempts, paymentMethods } from "@/db/schema";
import { redactSensitiveData } from "@/lib/domain/audit";
import {
  maybeAwardOrderLoyaltyPointsWithinTx,
  restoreOrderStockWithinTx,
  reverseOrderBenefitsWithinTx,
} from "@/lib/domain/order-benefits";
import { isManualPaymentMethodReady } from "@/lib/domain/payments-config";

export interface PaymentInitiationResult {
  initialOrderStatus: "pending_payment" | "processing" | "on_hold";
  initialPaymentStatus: "unpaid" | "pending_verification" | "paid";
  attemptStatus: "initiated" | "pending" | "succeeded";
  redirectUrl?: string;
  instructions?: string | null;
}

export class PaymentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function getPaymentGatewayReadiness() {
  return {
    sslcommerz: {
      configured: Boolean(
        process.env.SSLCOMMERZ_STORE_ID?.trim() &&
          process.env.SSLCOMMERZ_STORE_PASSWD?.trim(),
      ),
      sandbox: process.env.SSLCOMMERZ_SANDBOX !== "false",
    },
    bkashTokenized: {
      configured: Boolean(
        process.env.BKASH_APP_KEY?.trim() &&
          process.env.BKASH_APP_SECRET?.trim() &&
          process.env.BKASH_USERNAME?.trim() &&
          process.env.BKASH_PASSWORD?.trim(),
      ),
    },
    nagadCheckout: {
      configured: false, // Automatic Nagad API is not built yet; use Manual Nagad after setting account details.
    },
  };
}

export function resolvePaymentInitiation(params: {
  methodCode: string;
  paymentReference?: string | null;
  codRequiresConfirmation?: boolean;
}): PaymentInitiationResult {
  const db = getDb();
  const method = db
    .select()
    .from(paymentMethods)
    .where(eq(paymentMethods.code, params.methodCode))
    .get();

  if (!method || !method.isEnabled) {
    throw new PaymentError("Selected payment method is unavailable.", 400);
  }

  if (!isManualPaymentMethodReady(method)) {
    throw new PaymentError(
      `${method.name} is not ready for checkout yet. Please choose another payment method.`,
      400,
    );
  }

  if (method.code === "cod") {
    return {
      // Task 3.7: New COD orders start as Waiting ("on_hold") when confirmation is active
      initialOrderStatus: params.codRequiresConfirmation === false ? "processing" : "on_hold",
      initialPaymentStatus: "unpaid",
      attemptStatus: "pending",
      instructions: method.instructions,
    };
  }

  if (
    method.code === "manual_bkash" ||
    method.code === "manual_nagad" ||
    method.code === "manual_bank"
  ) {
    const ref = params.paymentReference?.trim() ?? "";
    if (method.requiresReference && ref.length < 4) {
      throw new PaymentError(
        `Please enter a valid transaction reference ID for ${method.name}.`,
        400,
      );
    }
    return {
      initialOrderStatus: "on_hold",
      initialPaymentStatus: "pending_verification",
      attemptStatus: "pending",
      instructions: method.instructions,
    };
  }

  if (method.code === "sslcommerz") {
    const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim();
    const storePass = process.env.SSLCOMMERZ_STORE_PASSWD?.trim();
    if (!storeId || !storePass) {
      throw new PaymentError(
        "SSLCommerz is not configured yet (missing merchant credentials).",
        503,
      );
    }
    return {
      initialOrderStatus: "pending_payment",
      initialPaymentStatus: "unpaid",
      attemptStatus: "initiated",
      instructions: "Awaiting authoritative SSLCommerz webhook verification.",
    };
  }

  throw new PaymentError(`Unsupported payment method: ${method.code}`, 400);
}

/**
 * Verifies an HMAC-SHA256 webhook signature in constant time.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !signatureHeader) return false;
  const cleaned = signatureHeader.replace(/^sha256=/i, "").trim();
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(cleaned, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface PaymentWebhookPayload {
  eventId: string;
  orderNumber: string;
  status: "paid" | "failed" | "refunded";
  amountMinor: number;
  transactionRef?: string;
}

/**
 * Authoritative, signature-verified, replay-safe payment webhook handler.
 * Never marks an order paid from a browser success URL alone.
 */
export function processSignedPaymentWebhook(params: {
  provider: string;
  rawBody: string;
  signatureHeader: string | null | undefined;
  secretOverride?: string;
}): { processed: boolean; duplicate: boolean; orderId: string; orderStatus: string } {
  const secret = params.secretOverride ?? process.env.SSLCOMMERZ_WEBHOOK_SECRET;

  if (!verifyWebhookSignature(params.rawBody, params.signatureHeader, secret)) {
    throw new PaymentError("Invalid webhook signature.", 401);
  }

  let parsed: PaymentWebhookPayload;
  try {
    parsed = JSON.parse(params.rawBody) as PaymentWebhookPayload;
  } catch {
    throw new PaymentError("Malformed webhook JSON payload.", 400);
  }

  if (
    !parsed.eventId ||
    !parsed.orderNumber ||
    !["paid", "failed", "refunded"].includes(parsed.status) ||
    !Number.isInteger(parsed.amountMinor)
  ) {
    throw new PaymentError("Incomplete webhook payload.", 400);
  }

  const sqlite = getSqlite();
  const db = getDb();

  const tx = sqlite.transaction(() => {
    // 1. Replay / duplicate event protection
    const existingAttempt = db
      .select()
      .from(paymentAttempts)
      .where(
        and(
          eq(paymentAttempts.provider, params.provider),
          eq(paymentAttempts.providerEventId, parsed.eventId),
        ),
      )
      .get();

    const order = db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, parsed.orderNumber))
      .get();

    if (!order) {
      throw new PaymentError(`Order ${parsed.orderNumber} not found.`, 404);
    }

    if (existingAttempt) {
      return {
        processed: false,
        duplicate: true,
        orderId: order.id,
        orderStatus: order.status,
      };
    }

    // 2. Verify authoritative amount matches order total for paid confirmations
    if (parsed.status === "paid" && parsed.amountMinor !== order.totalMinor) {
      throw new PaymentError(
        `Amount mismatch: expected ${order.totalMinor}, got ${parsed.amountMinor}.`,
        400,
      );
    }

    const now = new Date().toISOString();

    db.insert(paymentAttempts)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        provider: params.provider,
        providerEventId: parsed.eventId,
        amountMinor: parsed.amountMinor,
        status: parsed.status === "paid" ? "succeeded" : parsed.status,
        redactedPayloadJson: JSON.stringify(redactSensitiveData(parsed)),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    let nextOrderStatus = order.status;
    let nextPaymentStatus = order.paymentStatus;

    if (parsed.status === "paid" && order.paymentStatus !== "paid") {
      nextPaymentStatus = "paid";
      if (order.status === "pending_payment" || order.status === "on_hold") {
        nextOrderStatus = "processing";
      }
    } else if (parsed.status === "failed" && order.paymentStatus !== "paid") {
      nextPaymentStatus = "failed";
      nextOrderStatus = "failed";
      // Task 2.7 & 2.1: Restore stock and reverse benefits idempotently on failed online payment
      restoreOrderStockWithinTx(db, {
        orderId: order.id,
        reason: "order_failed_restock",
        actorUserId: null,
        note: `Payment failed via ${params.provider} for ${order.orderNumber}`,
      });
      reverseOrderBenefitsWithinTx(db, {
        orderId: order.id,
        reason: "payment_failed",
        actorUserId: null,
      });
    } else if (parsed.status === "refunded") {
      nextPaymentStatus = "refunded";
      nextOrderStatus = "refunded";
      reverseOrderBenefitsWithinTx(db, {
        orderId: order.id,
        reason: "webhook_refund",
        actorUserId: null,
      });
    }

    db.update(orders)
      .set({
        status: nextOrderStatus,
        paymentStatus: nextPaymentStatus,
        ...(nextOrderStatus === "failed" ? { fulfillmentStatus: "cancelled" as const } : {}),
        paymentReference: parsed.transactionRef ?? order.paymentReference,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();

    // Task 2.2: If already delivered and payment just succeeded, grant pending loyalty points
    if (nextPaymentStatus === "paid") {
      maybeAwardOrderLoyaltyPointsWithinTx(db, order.id);
    }

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        type: "payment_change",
        message: `Webhook (${params.provider}) verified: payment ${nextPaymentStatus}.`,
        visibleToCustomer: parsed.status === "paid",
        actorUserId: null,
        createdAt: now,
      })
      .run();

    return {
      processed: true,
      duplicate: false,
      orderId: order.id,
      orderStatus: nextOrderStatus,
    };
  });

  return tx.immediate();
}
