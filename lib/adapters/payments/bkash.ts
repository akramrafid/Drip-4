import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { orderEvents, orders, paymentSessions } from "@/db/schema";
import { redactSensitiveData } from "@/lib/domain/audit";
import {
  maybeAwardOrderLoyaltyPointsWithinTx,
  restoreOrderStockWithinTx,
  reverseOrderBenefitsWithinTx,
} from "@/lib/domain/order-benefits";
import { PaymentError } from "./index";

export interface BkashTokenizedConfig {
  appKey: string;
  appSecret: string;
  username: string;
  password: string;
  baseUrl: string;
}

export function getBkashTokenizedConfig(): BkashTokenizedConfig | null {
  const appKey = process.env.BKASH_APP_KEY?.trim();
  const appSecret = process.env.BKASH_APP_SECRET?.trim();
  const username = process.env.BKASH_USERNAME?.trim();
  const password = process.env.BKASH_PASSWORD?.trim();
  if (!appKey || !appSecret || !username || !password) return null;
  const baseUrl =
    process.env.BKASH_SANDBOX === "false"
      ? "https://tokenized.pay.bka.sh/v1.2.0-beta"
      : "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
  return { appKey, appSecret, username, password, baseUrl };
}

/**
 * Task 3.6 Step 1: Grant tokenized bKash bearer token.
 */
export async function grantBkashToken(
  cfg: BkashTokenizedConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl(`${cfg.baseUrl}/tokenized/checkout/token/grant`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      username: cfg.username,
      password: cfg.password,
    },
    body: JSON.stringify({
      app_key: cfg.appKey,
      app_secret: cfg.appSecret,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new PaymentError(`bKash token grant failed (HTTP ${res.status}).`, 502);
  }
  const data = (await res.json()) as { id_token?: string; statusMessage?: string };
  if (!data.id_token) {
    throw new PaymentError(data.statusMessage || "bKash did not return an id_token.", 502);
  }
  return data.id_token;
}

/**
 * Task 3.6 Step 2: Create a bKash Tokenized Checkout payment and save paymentID in `payment_sessions`.
 */
export async function createBkashPayment(params: {
  orderId: string;
  callbackUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ paymentId: string; bkashUrl: string; tranId: string }> {
  const cfg = getBkashTokenizedConfig();
  if (!cfg) {
    throw new PaymentError("Automatic bKash checkout credentials are not configured.", 503);
  }
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new PaymentError("Order not found.", 404);

  const doFetch = params.fetchImpl ?? fetch;
  const idToken = await grantBkashToken(cfg, doFetch);
  const tranId = `${order.orderNumber}-BK-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  const res = await doFetch(`${cfg.baseUrl}/tokenized/checkout/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: idToken,
      "X-APP-Key": cfg.appKey,
    },
    body: JSON.stringify({
      mode: "0011",
      payerReference: order.customerPhone,
      callbackURL: params.callbackUrl,
      amount: (order.totalMinor / 100).toFixed(2),
      currency: "BDT",
      intent: "sale",
      merchantInvoiceNumber: tranId,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new PaymentError(`bKash create payment failed (HTTP ${res.status}).`, 502);
  }
  const data = (await res.json()) as {
    paymentID?: string;
    bkashURL?: string;
    statusCode?: string;
    statusMessage?: string;
  };
  if (!data.paymentID || !data.bkashURL) {
    throw new PaymentError(data.statusMessage || "bKash did not return a payment URL.", 502);
  }

  const now = new Date().toISOString();
  db.insert(paymentSessions)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      provider: "bkash",
      tranId,
      sessionKey: data.paymentID,
      gatewayUrl: data.bkashURL,
      amountMinor: order.totalMinor,
      status: "initiated",
      valId: null,
      riskLevel: 0,
      rawSummaryJson: JSON.stringify(redactSensitiveData({ paymentID: data.paymentID })),
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return { paymentId: data.paymentID, bkashUrl: data.bkashURL, tranId };
}

/**
 * Task 3.6 Steps 3–4: Execute bKash payment after callback.
 * If execute times out or throws a network error, ALWAYS queries payment status before deciding!
 */
export async function executeOrQueryBkashPayment(params: {
  paymentId: string;
  callbackStatus?: "success" | "cancel" | "failure";
  fetchImpl?: typeof fetch;
}): Promise<{
  outcome: "paid" | "cancelled" | "failed" | "duplicate";
  orderId: string;
  trxId?: string;
}> {
  const cfg = getBkashTokenizedConfig();
  if (!cfg) {
    throw new PaymentError("Automatic bKash checkout credentials are not configured.", 503);
  }
  const db = getDb();
  const session = db
    .select()
    .from(paymentSessions)
    .where(eq(paymentSessions.sessionKey, params.paymentId))
    .get();
  if (!session) throw new PaymentError("Unknown bKash paymentID.", 404);
  if (session.status === "validated") {
    return { outcome: "duplicate", orderId: session.orderId };
  }

  const sqlite = getSqlite();

  if (params.callbackStatus === "cancel" || params.callbackStatus === "failure") {
    const outcome = params.callbackStatus === "cancel" ? "cancelled" : "failed";
    sqlite.transaction(() => {
      const order = db.select().from(orders).where(eq(orders.id, session.orderId)).get();
      if (!order) return;
      const now = new Date().toISOString();
      db.update(paymentSessions)
        .set({ status: outcome, updatedAt: now })
        .where(eq(paymentSessions.id, session.id))
        .run();
      if (order.paymentStatus !== "paid") {
        restoreOrderStockWithinTx(db, {
          orderId: order.id,
          reason: "order_failed_restock",
          actorUserId: null,
          note: `bKash ${outcome} (${params.paymentId})`,
        });
        reverseOrderBenefitsWithinTx(db, {
          orderId: order.id,
          reason: `bkash_${outcome}`,
          actorUserId: null,
        });
        db.update(orders)
          .set({
            status: outcome === "cancelled" ? "cancelled" : "failed",
            paymentStatus: "failed",
            fulfillmentStatus: "cancelled",
            updatedAt: now,
          })
          .where(eq(orders.id, order.id))
          .run();
      }
    }).immediate();
    return { outcome, orderId: session.orderId };
  }

  const doFetch = params.fetchImpl ?? fetch;
  const idToken = await grantBkashToken(cfg, doFetch);

  type BkashExecPayload = {
    transactionStatus?: string;
    trxID?: string;
    amount?: string;
    statusCode?: string;
  };
  let resultData: BkashExecPayload | null = null;

  try {
    const execRes = await doFetch(`${cfg.baseUrl}/tokenized/checkout/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: idToken,
        "X-APP-Key": cfg.appKey,
      },
      body: JSON.stringify({ paymentID: params.paymentId }),
      signal: AbortSignal.timeout(15000),
    });
    if (execRes.ok) {
      resultData = (await execRes.json()) as BkashExecPayload;
    }
  } catch {
    // Execute timed out or network errored -> MUST query before deciding!
    resultData = null;
  }

  if (!resultData || !resultData.transactionStatus) {
    const queryRes = await doFetch(`${cfg.baseUrl}/tokenized/checkout/payment/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: idToken,
        "X-APP-Key": cfg.appKey,
      },
      body: JSON.stringify({ paymentID: params.paymentId }),
      signal: AbortSignal.timeout(10000),
    });
    if (queryRes.ok) {
      resultData = (await queryRes.json()) as BkashExecPayload;
    }
  }

  const finalPayload = resultData;
  const completed =
    Boolean(finalPayload) &&
    finalPayload?.transactionStatus === "Completed" &&
    Boolean(finalPayload?.trxID);
  const paidMinor = Math.round(Number(finalPayload?.amount ?? 0) * 100);

  return sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, session.orderId)).get();
    if (!order) throw new PaymentError("Order not found.", 404);
    const now = new Date().toISOString();

    if (completed && finalPayload?.trxID && paidMinor === order.totalMinor) {
      db.update(paymentSessions)
        .set({
          status: "validated",
          valId: finalPayload.trxID,
          rawSummaryJson: JSON.stringify(redactSensitiveData(finalPayload)),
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
          paymentReference: finalPayload.trxID.toUpperCase(),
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
          message: `Automatic bKash payment completed (TrxID: ${finalPayload.trxID}).`,
          visibleToCustomer: true,
          actorUserId: null,
          createdAt: now,
        })
        .run();

      return { outcome: "paid" as const, orderId: order.id, trxId: finalPayload.trxID };
    }

    db.update(paymentSessions)
      .set({
        status: "failed",
        rawSummaryJson: JSON.stringify(redactSensitiveData(finalPayload ?? {})),
        updatedAt: now,
      })
      .where(eq(paymentSessions.id, session.id))
      .run();

    if (order.paymentStatus !== "paid") {
      restoreOrderStockWithinTx(db, {
        orderId: order.id,
        reason: "order_failed_restock",
        actorUserId: null,
        note: `bKash execute/query failed (${params.paymentId})`,
      });
      reverseOrderBenefitsWithinTx(db, {
        orderId: order.id,
        reason: "bkash_failed",
        actorUserId: null,
      });
      db.update(orders)
        .set({
          status: "failed",
          paymentStatus: "failed",
          fulfillmentStatus: "cancelled",
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .run();
    }

    return { outcome: "failed" as const, orderId: order.id };
  }).immediate();
}
