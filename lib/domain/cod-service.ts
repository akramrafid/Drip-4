import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { blockedPhones, orderEvents, orders } from "@/db/schema";
import {
  sendNotificationEvent,
  sendOrderLifecycleNotification,
} from "@/lib/adapters/notifications";
import { recordAuditLog } from "./audit";
import { ensureSeededOnce, getStoreSettingsMap } from "./catalog-service";
import { formatTkMinor } from "./money";
import { normalizeBangladeshPhone } from "./phone";

export class CodError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function hashCodOtp(code: string): string {
  return crypto.createHash("sha256").update(code.trim()).digest("hex");
}

export function isPhoneBlocked(rawPhone: string): typeof blockedPhones.$inferSelect | null {
  ensureSeededOnce();
  const normalized = normalizeBangladeshPhone(rawPhone);
  if (!normalized) return null;
  const db = getDb();
  return db.select().from(blockedPhones).where(eq(blockedPhones.phone, normalized)).get() ?? null;
}

export function listBlockedPhones() {
  ensureSeededOnce();
  const db = getDb();
  return db.select().from(blockedPhones).orderBy(desc(blockedPhones.createdAt)).all();
}

export function blockPhoneNumber(params: {
  phone: string;
  reason: string;
  actor: { id: string; email: string; role: string };
}) {
  ensureSeededOnce();
  const normalized = normalizeBangladeshPhone(params.phone);
  if (!normalized) {
    throw new CodError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).", 400);
  }
  const reason = params.reason.trim();
  if (reason.length < 3) {
    throw new CodError("Enter a short reason for blocking this number.", 400);
  }
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db.select().from(blockedPhones).where(eq(blockedPhones.phone, normalized)).get();
  if (existing) {
    db.update(blockedPhones)
      .set({ reason, blockedByUserId: params.actor.id, createdAt: now })
      .where(eq(blockedPhones.phone, normalized))
      .run();
  } else {
    db.insert(blockedPhones)
      .values({
        phone: normalized,
        reason,
        blockedByUserId: params.actor.id,
        createdAt: now,
      })
      .run();
  }

  recordAuditLog({
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    action: "phone.blocked",
    entityType: "blocked_phone",
    entityId: normalized,
    summary: `Blocked phone ${normalized} for COD: ${reason}`,
  });

  return db.select().from(blockedPhones).where(eq(blockedPhones.phone, normalized)).get()!;
}

export function unblockPhoneNumber(
  rawPhone: string,
  actor: { id: string; email: string; role: string },
) {
  ensureSeededOnce();
  const normalized = normalizeBangladeshPhone(rawPhone);
  if (!normalized) {
    throw new CodError("Enter a valid Bangladesh phone number.", 400);
  }
  const db = getDb();
  db.delete(blockedPhones).where(eq(blockedPhones.phone, normalized)).run();
  recordAuditLog({
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "phone.unblocked",
    entityType: "blocked_phone",
    entityId: normalized,
    summary: `Unblocked phone ${normalized}`,
  });
  return { ok: true, phone: normalized };
}

export interface PhoneOrderHistory {
  phone: string;
  total: number;
  delivered: number;
  cancelled: number;
  refused: number;
  openCod: number;
  blocked: boolean;
  blockReason: string | null;
}

/**
 * Task 3.7: Returns COD & overall delivery history for a phone number so staff can spot repeat refusals.
 */
export function getPhoneOrderHistory(rawPhone: string): PhoneOrderHistory {
  ensureSeededOnce();
  const normalized = normalizeBangladeshPhone(rawPhone) ?? rawPhone.trim();
  const db = getDb();
  const allRows = db
    .select({
      customerPhone: orders.customerPhone,
      status: orders.status,
      paymentMethodCode: orders.paymentMethodCode,
      fulfillmentStatus: orders.fulfillmentStatus,
    })
    .from(orders)
    .all();

  const matching = allRows.filter((row) => {
    const rowNorm = normalizeBangladeshPhone(row.customerPhone) ?? row.customerPhone.trim();
    return rowNorm === normalized;
  });

  let delivered = 0;
  let cancelled = 0;
  let refused = 0;
  let openCod = 0;

  for (const row of matching) {
    if (row.fulfillmentStatus === "delivered" || row.status === "completed") {
      delivered++;
    }
    if (row.status === "cancelled" || row.status === "failed") {
      cancelled++;
    }
    if (row.fulfillmentStatus === "returned" && row.paymentMethodCode === "cod") {
      refused++;
    }
    if (
      row.paymentMethodCode === "cod" &&
      (row.status === "on_hold" || row.status === "pending_payment" || row.status === "processing") &&
      row.fulfillmentStatus !== "delivered" &&
      row.fulfillmentStatus !== "returned" &&
      row.fulfillmentStatus !== "cancelled"
    ) {
      openCod++;
    }
  }

  const blockRow = isPhoneBlocked(normalized);
  return {
    phone: normalized,
    total: matching.length,
    delivered,
    cancelled,
    refused,
    openCod,
    blocked: Boolean(blockRow),
    blockReason: blockRow?.reason ?? null,
  };
}

/**
 * Task 3.7: Decides whether a new COD order must start in Waiting ("on_hold") for confirmation.
 * Settings: `cod_confirmation_mode` = "all" | "first_only" | "above_amount" | "off"
 */
export function shouldRequireCodConfirmation(params: {
  phone: string;
  totalMinor: number;
}): boolean {
  const settings = getStoreSettingsMap();
  const mode = (settings.cod_confirmation_mode || "all").trim().toLowerCase();
  if (mode === "off") return false;
  if (mode === "all") return true;
  if (mode === "first_only") {
    const history = getPhoneOrderHistory(params.phone);
    return history.delivered === 0;
  }
  if (mode === "above_amount") {
    const thresholdMinor = Math.max(0, Number(settings.cod_confirmation_min_minor || 0));
    return params.totalMinor >= thresholdMinor;
  }
  return true;
}

export function getCodBlockedMessage(): string {
  const settings = getStoreSettingsMap();
  const supportPhone = settings.support_phone?.trim();
  const supportEmail = settings.contact_email?.trim();
  const contactHint = supportPhone
    ? `Please call or message us at ${supportPhone} for help placing your order.`
    : supportEmail
      ? `Please contact us at ${supportEmail} for help placing your order.`
      : "Please contact our support team for help placing your order.";
  return `Cash on Delivery is currently unavailable for this phone number. ${contactHint}`;
}

export function getCodOpenLimitMessage(limit: number): string {
  const settings = getStoreSettingsMap();
  const supportPhone = settings.support_phone?.trim();
  const contactHint = supportPhone
    ? ` Need help? Call ${supportPhone}.`
    : "";
  return `You already have ${limit} active Cash on Delivery orders in progress. Please wait for an order to be delivered or pay online.${contactHint}`;
}

/**
 * Task 3.7: One-tap staff confirmation (or customer SMS OTP confirmation) moving a Waiting COD
 * order from `on_hold` -> `processing` and sending the `order_confirmed` SMS + email.
 */
export function confirmCodOrder(params: {
  orderId: string;
  confirmedBy: string;
  actor?: { id: string; email: string; role: string } | null;
}) {
  const sqlite = getSqlite();
  const db = getDb();

  const updated = sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!order) throw new CodError("Order not found.", 404);
    if (order.paymentMethodCode !== "cod") {
      throw new CodError("Only Cash on Delivery orders use COD confirmation.", 400);
    }
    if (order.status === "cancelled" || order.status === "failed" || order.status === "refunded") {
      throw new CodError(`Cannot confirm a ${order.status} order.`, 400);
    }
    if (order.status !== "on_hold" && order.codConfirmedAt) {
      return { order, alreadyConfirmed: true };
    }

    const now = new Date().toISOString();
    db.update(orders)
      .set({
        status: order.status === "on_hold" || order.status === "pending_payment" ? "processing" : order.status,
        codConfirmedAt: now,
        codConfirmedBy: params.confirmedBy,
        codOtpHash: null,
        codOtpExpiresAt: null,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        type: "cod_confirmed",
        message: `Cash on Delivery order confirmed (${params.confirmedBy}). Ready to pack.`,
        visibleToCustomer: true,
        actorUserId: params.actor?.id ?? null,
        createdAt: now,
      })
      .run();

    if (params.actor) {
      recordAuditLog({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: "order.cod_confirmed",
        entityType: "order",
        entityId: order.id,
        summary: `Confirmed COD order ${order.orderNumber} (${params.confirmedBy})`,
      });
    }

    const fresh = db.select().from(orders).where(eq(orders.id, order.id)).get()!;
    return { order: fresh, alreadyConfirmed: false };
  }).immediate();

  if (!updated.alreadyConfirmed) {
    void sendOrderLifecycleNotification({
      eventKey: "order_confirmed",
      customerPhone: updated.order.customerPhone,
      customerEmail: updated.order.customerEmail,
      orderId: updated.order.id,
      variables: {
        customerName: updated.order.customerName,
        orderNumber: updated.order.orderNumber,
        totalFormatted: formatTkMinor(updated.order.totalMinor),
      },
    });
  }

  return updated;
}

/** How long one SMS code works. */
export const COD_CODE_MS = 15 * 60 * 1000;

/**
 * Task 3.7: Issues a 6-digit SMS confirmation OTP (15 min TTL, stored hashed, redacted in logs).
 */
export async function issueCodOtp(orderId: string): Promise<{ expiresAt: string; devCode?: string }> {
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!order) throw new CodError("Order not found.", 404);
  if (order.paymentMethodCode !== "cod" || order.status !== "on_hold") {
    throw new CodError("This order is not waiting for COD confirmation.", 400);
  }

  const code = String(crypto.randomInt(100000, 999999));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + COD_CODE_MS).toISOString();

  db.update(orders)
    .set({
      codOtpHash: hashCodOtp(code),
      codOtpExpiresAt: expiresAt,
      updatedAt: now.toISOString(),
    })
    .where(eq(orders.id, order.id))
    .run();

  await sendNotificationEvent({
    eventKey: "cod_otp",
    channel: "sms",
    recipient: order.customerPhone,
    variables: {
      customerName: order.customerName,
      orderNumber: order.orderNumber,
      otpCode: code,
    },
    referenceType: "order",
    referenceId: order.id,
  });

  return {
    expiresAt,
    ...(process.env.NODE_ENV !== "production" ? { devCode: code } : {}),
  };
}

/**
 * Task 3.7: Verifies the customer's 6-digit SMS OTP in constant time and confirms the COD order.
 */
export function verifyCodOtp(params: { orderId: string; code: string }) {
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new CodError("Order not found.", 404);
  if (!order.codOtpHash || !order.codOtpExpiresAt) {
    throw new CodError("No confirmation code has been requested for this order.", 400);
  }
  if (new Date(order.codOtpExpiresAt).getTime() < Date.now()) {
    throw new CodError("This confirmation code has expired. Please request a new code.", 400);
  }
  const suppliedHash = hashCodOtp(params.code);
  const a = Buffer.from(suppliedHash, "hex");
  const b = Buffer.from(order.codOtpHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new CodError("Invalid confirmation code. Please check your SMS and try again.", 400);
  }

  return confirmCodOrder({
    orderId: order.id,
    confirmedBy: "sms_otp",
    actor: null,
  });
}
