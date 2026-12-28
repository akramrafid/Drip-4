import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  orderEvents,
  orderItems,
  orders,
  refunds,
  returnRequests,
  type ReturnStatus,
} from "@/db/schema";
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { recordAuditLog } from "./audit";
import { getStoreSettingsMap } from "./catalog-service";
import { isFeatureEnabled } from "./feature-flags";
import { dispatchOutboundWebhook } from "./integrations-service";
import { restoreVariantStockWithinTx } from "./inventory";
import { formatMoneyMinor } from "./money";
import { OrderError } from "./orders-service";

export interface ReturnLineItemInput {
  orderItemId: string;
  quantity: number;
  exchangeSize?: string;
}

export function listOrderRefunds(orderId: string) {
  const db = getDb();
  return db
    .select()
    .from(refunds)
    .where(eq(refunds.orderId, orderId))
    .orderBy(desc(refunds.createdAt))
    .all();
}

/**
 * Records an authoritative partial or full refund on an order, updates paymentStatus
 * (`partially_refunded` vs `refunded`), optionally restores variant stock idempotently,
 * logs an order event + audit entry, and queues a customer refund notification.
 */
export function recordOrderRefund(params: {
  orderId: string;
  amountMinor: number;
  reason: string;
  restockItems?: { variantId: string; quantity: number }[];
  restockAll?: boolean;
  providerRefundId?: string | null;
  actor: { id: string; email: string; role: string };
}) {
  if (!Number.isInteger(params.amountMinor) || params.amountMinor <= 0) {
    throw new OrderError("Refund amount must be a positive integer in paisa.", 400);
  }
  const sqlite = getSqlite();
  const db = getDb();

  const result = sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!order) throw new OrderError("Order not found.", 404);

    const remainingRefundable = Math.max(0, order.totalMinor - order.refundedMinor);
    if (params.amountMinor > remainingRefundable) {
      throw new OrderError(
        `Refund exceeds refundable balance (${formatMoneyMinor(remainingRefundable)} remaining).`,
        400,
      );
    }

    const now = new Date().toISOString();
    const newRefundedTotal = order.refundedMinor + params.amountMinor;
    const isFullRefund = newRefundedTotal >= order.totalMinor;
    const nextPaymentStatus = isFullRefund ? "refunded" : "partially_refunded";
    const nextOrderStatus = isFullRefund ? "refunded" : order.status;

    let didRestock = false;
    let nextRestockedAt = order.restockedAt;

    if (params.restockItems && params.restockItems.length > 0) {
      for (const line of params.restockItems) {
        if (!line.variantId || line.quantity <= 0) continue;
        restoreVariantStockWithinTx(db, {
          variantId: line.variantId,
          quantity: line.quantity,
          reason: "order_refund_restock",
          referenceId: order.id,
          actorUserId: params.actor.id,
          note: `Partial refund restock for ${order.orderNumber}: ${params.reason}`,
        });
        didRestock = true;
      }
    } else if (params.restockAll && !order.restockedAt) {
      const items = db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .all();
      for (const item of items) {
        if (!item.variantId) continue;
        restoreVariantStockWithinTx(db, {
          variantId: item.variantId,
          quantity: item.quantity,
          reason: "order_refund_restock",
          referenceId: order.id,
          actorUserId: params.actor.id,
          note: `Full refund restock for ${order.orderNumber}`,
        });
      }
      didRestock = true;
      nextRestockedAt = now;
    }

    const refundId = crypto.randomUUID();
    db.insert(refunds)
      .values({
        id: refundId,
        orderId: order.id,
        amountMinor: params.amountMinor,
        reason: params.reason.trim(),
        provider: order.paymentMethodCode,
        providerRefundId: params.providerRefundId?.trim() || null,
        status: "completed",
        restocked: didRestock,
        actorUserId: params.actor.id,
        createdAt: now,
      })
      .run();

    db.update(orders)
      .set({
        refundedMinor: newRefundedTotal,
        paymentStatus: nextPaymentStatus,
        status: nextOrderStatus,
        restockedAt: nextRestockedAt,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        type: "refund",
        message: `Refunded ${formatMoneyMinor(params.amountMinor)} (${params.reason.trim()})${didRestock ? " with stock restored" : ""}.`,
        visibleToCustomer: true,
        actorUserId: params.actor.id,
        createdAt: now,
      })
      .run();

    recordAuditLog({
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: "order.refunded",
      entityType: "order",
      entityId: order.id,
      summary: `Refunded ${formatMoneyMinor(params.amountMinor)} on ${order.orderNumber} (${nextPaymentStatus})`,
      metadata: { refundId, amountMinor: params.amountMinor, didRestock },
    });

    const refundRow = db.select().from(refunds).where(eq(refunds.id, refundId)).get()!;
    const updatedOrder = db.select().from(orders).where(eq(orders.id, order.id)).get()!;
    return { refund: refundRow, order: updatedOrder };
  }).immediate();

  // Fire-and-forget notification (never fails refund transaction)
  void sendNotificationEvent({
    eventKey: "order_refunded",
    recipient: result.order.customerEmail,
    variables: {
      customerName: result.order.customerName,
      orderNumber: result.order.orderNumber,
      refundAmountFormatted: formatMoneyMinor(params.amountMinor),
      reason: params.reason.trim(),
    },
    referenceType: "order",
    referenceId: result.order.id,
  });

  void dispatchOutboundWebhook("order.refunded", {
    orderId: result.order.id,
    orderNumber: result.order.orderNumber,
    refundId: result.refund.id,
    amountMinor: result.refund.amountMinor,
    paymentStatus: result.order.paymentStatus,
  });

  return result;
}

// --- Customer Return & Exchange Requests ---

export function listReturnRequestsAdmin(statusFilter?: string) {
  const db = getDb();
  const rows = db.select().from(returnRequests).orderBy(desc(returnRequests.createdAt)).all();
  const allOrders = db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      customerName: orders.customerName,
      totalMinor: orders.totalMinor,
      refundedMinor: orders.refundedMinor,
    })
    .from(orders)
    .all();
  const orderMap = new Map(allOrders.map((o) => [o.id, o]));

  const filtered =
    statusFilter && statusFilter !== "all"
      ? rows.filter((r) => r.status === statusFilter)
      : rows;

  return filtered.map((r) => {
    const o = orderMap.get(r.orderId);
    let parsedItems: ReturnLineItemInput[] = [];
    try {
      parsedItems = JSON.parse(r.itemsJson);
    } catch {
      parsedItems = [];
    }
    return {
      ...r,
      items: parsedItems,
      orderNumber: o?.orderNumber ?? "Unknown",
      customerName: o?.customerName ?? r.customerEmail,
      orderTotalMinor: o?.totalMinor ?? 0,
      orderRefundedMinor: o?.refundedMinor ?? 0,
    };
  });
}

export function listCustomerReturnRequests(userId: string) {
  const db = getDb();
  const rows = db
    .select()
    .from(returnRequests)
    .where(eq(returnRequests.userId, userId))
    .orderBy(desc(returnRequests.createdAt))
    .all();

  const allOrders = db
    .select({ id: orders.id, orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.userId, userId))
    .all();
  const orderMap = new Map(allOrders.map((o) => [o.id, o.orderNumber]));

  return rows.map((r) => ({
    ...r,
    orderNumber: orderMap.get(r.orderId) ?? r.orderId,
  }));
}

export function createReturnRequest(params: {
  orderId: string;
  userId: string;
  customerEmail: string;
  type: "return" | "exchange";
  reason: string;
  items?: ReturnLineItemInput[];
}) {
  if (!isFeatureEnabled("returns_enabled", true)) {
    throw new OrderError("Return requests are currently disabled.", 403);
  }
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order || order.userId !== params.userId) {
    throw new OrderError("Order not found.", 404);
  }
  if (order.status === "cancelled" || order.status === "failed") {
    throw new OrderError("Cancelled or failed orders are not eligible for return.", 400);
  }

  const settings = getStoreSettingsMap();
  const windowDays = Math.max(1, Number(settings.return_window_days || 7));
  const ageDays = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays > windowDays + 30) {
    // Allow generous tolerance for delivery lag while enforcing policy window
    throw new OrderError(`Return window (${windowDays} days after delivery) has passed.`, 400);
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.insert(returnRequests)
    .values({
      id,
      orderId: order.id,
      userId: params.userId,
      customerEmail: params.customerEmail.toLowerCase(),
      type: params.type,
      status: "requested",
      reason: params.reason.trim(),
      itemsJson: JSON.stringify(params.items ?? []),
      resolutionNote: null,
      refundAmountMinor: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "return_request",
      message: `Customer submitted a ${params.type} request: ${params.reason.trim()}`,
      visibleToCustomer: true,
      actorUserId: params.userId,
      createdAt: now,
    })
    .run();

  const created = db.select().from(returnRequests).where(eq(returnRequests.id, id)).get()!;
  void dispatchOutboundWebhook("return.requested", {
    returnId: created.id,
    orderId: order.id,
    orderNumber: order.orderNumber,
    type: created.type,
    reason: created.reason,
  });
  return created;
}

export function updateReturnRequestAdmin(params: {
  returnId: string;
  status: ReturnStatus;
  resolutionNote?: string | null;
  issueRefundMinor?: number;
  restockItems?: boolean;
  actor: { id: string; email: string; role: string };
}) {
  const db = getDb();
  const existing = db
    .select()
    .from(returnRequests)
    .where(eq(returnRequests.id, params.returnId))
    .get();
  if (!existing) throw new OrderError("Return request not found.", 404);

  const order = db.select().from(orders).where(eq(orders.id, existing.orderId)).get();
  if (!order) throw new OrderError("Associated order not found.", 404);

  let refundRecordedMinor = existing.refundAmountMinor;

  if (params.issueRefundMinor && params.issueRefundMinor > 0) {
    const lineItems = db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .all();

    let requestedItems: ReturnLineItemInput[] = [];
    try {
      requestedItems = JSON.parse(existing.itemsJson);
    } catch {
      requestedItems = [];
    }

    const restockSpec =
      params.restockItems && requestedItems.length > 0
        ? requestedItems
            .map((ri) => {
              const match = lineItems.find((li) => li.id === ri.orderItemId);
              return match?.variantId
                ? { variantId: match.variantId, quantity: Math.min(ri.quantity, match.quantity) }
                : null;
            })
            .filter((x): x is { variantId: string; quantity: number } => Boolean(x))
        : undefined;

    recordOrderRefund({
      orderId: order.id,
      amountMinor: params.issueRefundMinor,
      reason: `Return #${existing.id.slice(0, 8)}: ${params.resolutionNote?.trim() || existing.reason}`,
      restockItems: restockSpec,
      restockAll: params.restockItems && (!restockSpec || restockSpec.length === 0),
      actor: params.actor,
    });
    refundRecordedMinor += params.issueRefundMinor;
  }

  const now = new Date().toISOString();
  db.update(returnRequests)
    .set({
      status: params.status,
      resolutionNote:
        params.resolutionNote !== undefined
          ? params.resolutionNote?.trim() || null
          : existing.resolutionNote,
      refundAmountMinor: refundRecordedMinor,
      updatedAt: now,
    })
    .where(eq(returnRequests.id, existing.id))
    .run();

  if (params.status === "received" || params.status === "refunded") {
    db.update(orders)
      .set({ fulfillmentStatus: "returned", updatedAt: now })
      .where(eq(orders.id, order.id))
      .run();
  }

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "return_update",
      message: `Return/exchange request marked as ${params.status}.${params.resolutionNote ? ` ${params.resolutionNote.trim()}` : ""}`,
      visibleToCustomer: true,
      actorUserId: params.actor.id,
      createdAt: now,
    })
    .run();

  recordAuditLog({
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    action: "return.updated",
    entityType: "return_request",
    entityId: existing.id,
    summary: `Updated return for ${order.orderNumber} to ${params.status}`,
  });

  void sendNotificationEvent({
    eventKey: "return_updated",
    recipient: order.customerEmail,
    variables: {
      customerName: order.customerName,
      orderNumber: order.orderNumber,
      returnType: existing.type,
      returnStatus: params.status,
      resolutionNote: params.resolutionNote?.trim() || "Updated by DRIP 4 support.",
    },
    referenceType: "return_request",
    referenceId: existing.id,
  });

  return db.select().from(returnRequests).where(eq(returnRequests.id, existing.id)).get()!;
}
