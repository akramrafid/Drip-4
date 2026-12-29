import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  orderEvents,
  orderItems,
  orders,
  productVariants,
  refunds,
  returnRequests,
  type ReturnStatus,
} from "@/db/schema";
import { sendOrderLifecycleNotification } from "@/lib/adapters/notifications";
import { recordAuditLog } from "./audit";
import { getStoreSettingsMap } from "./catalog-service";
import { isFeatureEnabled } from "./feature-flags";
import { dispatchOutboundWebhook } from "./integrations-service";
import { deductVariantStockWithinTx, restoreVariantStockWithinTx } from "./inventory";
import { formatMoneyMinor, formatTkMinor } from "./money";
import { reverseOrderBenefitsWithinTx } from "./order-benefits";
import { generateOrderNumber, OrderError } from "./orders-service";
import { creditGiftCardWithinTx } from "./promotions-service";

export interface ReturnLineItemInput {
  orderItemId: string;
  quantity: number;
  exchangeSize?: string;
}

const ALLOWED_RETURN_TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  requested: ["approved", "rejected"],
  approved: ["received", "rejected"],
  received: ["refunded", "exchanged", "rejected"],
  refunded: [],
  exchanged: [],
  rejected: [],
};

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
 * Task 2.3: Authoritative partial or full refund supporting cash-only, gift-card-only,
 * and mixed cash + gift card orders. Saves both parts separately, credits the gift card
 * atomically, optionally restores stock, and reverses remaining order benefits on full refund.
 */
export function recordOrderRefund(params: {
  orderId: string;
  amountMinor?: number;
  cashAmountMinor?: number;
  giftCardAmountMinor?: number;
  reason: string;
  restockItems?: { variantId: string; quantity: number }[];
  restockAll?: boolean;
  providerRefundId?: string | null;
  actor: { id: string; email: string; role: string };
}) {
  const sqlite = getSqlite();
  const db = getDb();

  const result = sqlite.transaction(() => {
    const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!order) throw new OrderError("Order not found.", 404);

    const remainingCash = Math.max(0, order.totalMinor - order.refundedMinor);
    const remainingGiftCard = Math.max(
      0,
      order.giftCardMinor - order.giftCardRefundedMinor,
    );
    const totalRemaining = remainingCash + remainingGiftCard;

    let cashPart = 0;
    let giftCardPart = 0;

    if (params.cashAmountMinor !== undefined || params.giftCardAmountMinor !== undefined) {
      cashPart = Math.trunc(params.cashAmountMinor ?? 0);
      giftCardPart = Math.trunc(params.giftCardAmountMinor ?? 0);
      if (cashPart < 0 || giftCardPart < 0 || cashPart + giftCardPart <= 0) {
        throw new OrderError("Refund amount must be a positive integer in paisa.", 400);
      }
      if (cashPart > remainingCash) {
        throw new OrderError(
          `Cash refund exceeds refundable cash balance (${formatMoneyMinor(remainingCash)} remaining).`,
          400,
        );
      }
      if (giftCardPart > remainingGiftCard) {
        throw new OrderError(
          `Gift card refund exceeds refundable gift card balance (${formatMoneyMinor(remainingGiftCard)} remaining).`,
          400,
        );
      }
    } else {
      const requested = params.amountMinor ?? 0;
      if (!Number.isInteger(requested) || requested <= 0) {
        throw new OrderError("Refund amount must be a positive integer in paisa.", 400);
      }
      if (requested > totalRemaining) {
        throw new OrderError(
          `Refund exceeds refundable balance (${formatMoneyMinor(totalRemaining)} remaining).`,
          400,
        );
      }
      // Allocate to cash payment method first, then back to gift card
      cashPart = Math.min(requested, remainingCash);
      giftCardPart = Math.min(requested - cashPart, remainingGiftCard);
    }

    const totalRefundMinor = cashPart + giftCardPart;
    const now = new Date().toISOString();

    if (giftCardPart > 0 && order.giftCardCode) {
      creditGiftCardWithinTx(db, {
        giftCardCode: order.giftCardCode,
        orderId: order.id,
        amountMinor: giftCardPart,
        note: `Refunded from order ${order.orderNumber}: ${params.reason.trim()}`,
      });
    }

    const newCashRefunded = order.refundedMinor + cashPart;
    const newGiftCardRefunded = order.giftCardRefundedMinor + giftCardPart;
    const isFullRefund =
      newCashRefunded >= order.totalMinor && newGiftCardRefunded >= order.giftCardMinor;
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
        amountMinor: totalRefundMinor,
        cashAmountMinor: cashPart,
        giftCardAmountMinor: giftCardPart,
        giftCardCode: giftCardPart > 0 ? order.giftCardCode : null,
        reason: params.reason.trim(),
        provider: cashPart > 0 ? order.paymentMethodCode : "gift_card",
        providerRefundId: params.providerRefundId?.trim() || null,
        status: "completed",
        restocked: didRestock,
        actorUserId: params.actor.id,
        createdAt: now,
      })
      .run();

    db.update(orders)
      .set({
        refundedMinor: newCashRefunded,
        giftCardRefundedMinor: newGiftCardRefunded,
        paymentStatus: nextPaymentStatus,
        status: nextOrderStatus,
        restockedAt: nextRestockedAt,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();

    // Task 2.1: On full refund, reverse coupon usage & loyalty points (gift card already refunded above)
    if (isFullRefund) {
      reverseOrderBenefitsWithinTx(db, {
        orderId: order.id,
        reason: "full_refund",
        actorUserId: params.actor.id,
      });
    }

    const partsLabel = [
      cashPart > 0 ? `${formatMoneyMinor(cashPart)} via ${order.paymentMethodName}` : null,
      giftCardPart > 0
        ? `${formatMoneyMinor(giftCardPart)} back to gift card ${order.giftCardCode ?? ""}`.trim()
        : null,
    ]
      .filter(Boolean)
      .join(" + ");

    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId: order.id,
        type: "refund",
        message: `Refunded ${formatMoneyMinor(totalRefundMinor)} (${partsLabel}) — ${params.reason.trim()}${didRestock ? " with stock restored" : ""}.`,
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
      summary: `Refunded ${formatMoneyMinor(totalRefundMinor)} on ${order.orderNumber} (${nextPaymentStatus})`,
      metadata: {
        refundId,
        amountMinor: totalRefundMinor,
        cashAmountMinor: cashPart,
        giftCardAmountMinor: giftCardPart,
        didRestock,
      },
    });

    const refundRow = db.select().from(refunds).where(eq(refunds.id, refundId)).get()!;
    const updatedOrder = db.select().from(orders).where(eq(orders.id, order.id)).get()!;
    return { refund: refundRow, order: updatedOrder, totalRefundMinor };
  }).immediate();

  void sendOrderLifecycleNotification({
    eventKey: "order_refunded",
    customerPhone: result.order.customerPhone,
    customerEmail: result.order.customerEmail,
    orderId: result.order.id,
    variables: {
      customerName: result.order.customerName,
      orderNumber: result.order.orderNumber,
      refundAmountFormatted: formatTkMinor(result.totalRefundMinor),
      reason: params.reason.trim(),
    },
  });

  void dispatchOutboundWebhook("order.refunded", {
    orderId: result.order.id,
    orderNumber: result.order.orderNumber,
    refundId: result.refund.id,
    amountMinor: result.refund.amountMinor,
    cashAmountMinor: result.refund.cashAmountMinor,
    giftCardAmountMinor: result.refund.giftCardAmountMinor,
    paymentStatus: result.order.paymentStatus,
  });

  return { refund: result.refund, order: result.order };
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
      giftCardMinor: orders.giftCardMinor,
      giftCardRefundedMinor: orders.giftCardRefundedMinor,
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
    const exOrder = r.exchangeOrderId ? orderMap.get(r.exchangeOrderId) : null;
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
      exchangeOrderNumber: exOrder?.orderNumber ?? null,
      customerName: o?.customerName ?? r.customerEmail,
      orderTotalMinor: (o?.totalMinor ?? 0) + (o?.giftCardMinor ?? 0),
      orderRefundedMinor: (o?.refundedMinor ?? 0) + (o?.giftCardRefundedMinor ?? 0),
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
  userId?: string | null;
  customerEmail: string;
  type: "return" | "exchange";
  reason: string;
  items?: ReturnLineItemInput[];
  allowGuest?: boolean;
  now?: Date;
}) {
  if (!isFeatureEnabled("returns_enabled", true)) {
    throw new OrderError("Return requests are currently disabled.", 403);
  }
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) {
    throw new OrderError("Order not found.", 404);
  }
  if (!params.allowGuest && order.userId !== params.userId) {
    throw new OrderError("Order not found.", 404);
  }
  if (order.status === "cancelled" || order.status === "failed" || order.status === "refunded") {
    throw new OrderError("Cancelled, failed, or refunded orders are not eligible for return.", 400);
  }

  // Task 2.4: Returns can ONLY be requested after delivery
  const isDelivered =
    order.fulfillmentStatus === "delivered" ||
    order.status === "completed" ||
    Boolean(order.deliveredAt);
  if (!isDelivered) {
    throw new OrderError(
      "You can request a return or exchange only after your order has been delivered.",
      400,
    );
  }

  // Task 2.4: Count return window strictly from the delivery date (no +30 day padding)
  const settings = getStoreSettingsMap();
  const windowDays = Math.max(1, Number(settings.return_window_days || 7));
  const deliveredTimestamp = order.deliveredAt ?? order.updatedAt;
  const nowMs = (params.now ?? new Date()).getTime();
  const ageDays = (nowMs - new Date(deliveredTimestamp).getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays > windowDays) {
    throw new OrderError(`Return window (${windowDays} days after delivery) has passed.`, 400);
  }

  const orderLines = db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .all();

  const normalizedItems: ReturnLineItemInput[] = [];
  if (params.items && params.items.length > 0) {
    for (const item of params.items) {
      const match = orderLines.find((li) => li.id === item.orderItemId);
      if (!match) {
        throw new OrderError("Selected item does not belong to this order.", 400);
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > match.quantity) {
        throw new OrderError(
          `Return quantity for ${match.productNameSnapshot} must be between 1 and ${match.quantity}.`,
          400,
        );
      }
      const exchangeSize = item.exchangeSize?.trim().toUpperCase() || undefined;
      if (params.type === "exchange" && !exchangeSize) {
        throw new OrderError(
          `Choose a replacement size for ${match.productNameSnapshot}.`,
          400,
        );
      }
      normalizedItems.push({
        orderItemId: match.id,
        quantity: item.quantity,
        ...(exchangeSize ? { exchangeSize } : {}),
      });
    }
  } else if (params.type === "exchange") {
    throw new OrderError("Select at least one item and replacement size for an exchange.", 400);
  }

  const now = (params.now ?? new Date()).toISOString();
  const id = crypto.randomUUID();
  db.insert(returnRequests)
    .values({
      id,
      orderId: order.id,
      userId: params.userId ?? order.userId ?? null,
      customerEmail: (params.customerEmail || order.customerEmail).toLowerCase(),
      type: params.type,
      status: "requested",
      reason: params.reason.trim(),
      itemsJson: JSON.stringify(normalizedItems),
      resolutionNote: null,
      refundAmountMinor: 0,
      restockedAt: null,
      exchangeOrderId: null,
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
      actorUserId: params.userId ?? null,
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
  const sqlite = getSqlite();
  const db = getDb();

  const existing = db
    .select()
    .from(returnRequests)
    .where(eq(returnRequests.id, params.returnId))
    .get();
  if (!existing) throw new OrderError("Return request not found.", 404);

  const order = db.select().from(orders).where(eq(orders.id, existing.orderId)).get();
  if (!order) throw new OrderError("Associated order not found.", 404);

  // Validate return lifecycle transition
  if (params.status !== existing.status) {
    const allowed = ALLOWED_RETURN_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(params.status)) {
      throw new OrderError(
        `Cannot move return request from "${existing.status}" to "${params.status}".`,
        400,
      );
    }
  }

  let requestedItems: ReturnLineItemInput[] = [];
  try {
    requestedItems = JSON.parse(existing.itemsJson);
  } catch {
    requestedItems = [];
  }

  const orderLines = db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .all();

  const now = new Date().toISOString();
  let restockedAt = existing.restockedAt;
  let exchangeOrderId = existing.exchangeOrderId;
  let exchangeOrderNumber: string | null = null;
  let refundRecordedMinor = existing.refundAmountMinor;

  // Step 1: Restock returned items immediately on "received" (or on refunded/exchanged if not yet restocked)
  // AND create linked ৳0 exchange order when completing an exchange — atomically in one transaction.
  sqlite.transaction(() => {
    const shouldRestockNow =
      Boolean(params.restockItems) &&
      !restockedAt &&
      (params.status === "received" ||
        params.status === "refunded" ||
        params.status === "exchanged");

    if (shouldRestockNow) {
      const restockTargets =
        requestedItems.length > 0
          ? requestedItems
              .map((ri) => {
                const match = orderLines.find((li) => li.id === ri.orderItemId);
                return match?.variantId
                  ? {
                      variantId: match.variantId,
                      quantity: Math.min(ri.quantity, match.quantity),
                    }
                  : null;
              })
              .filter((x): x is { variantId: string; quantity: number } => Boolean(x))
          : orderLines
              .filter((li) => Boolean(li.variantId))
              .map((li) => ({ variantId: li.variantId!, quantity: li.quantity }));

      for (const target of restockTargets) {
        restoreVariantStockWithinTx(db, {
          variantId: target.variantId,
          quantity: target.quantity,
          reason: "return_received_restock",
          referenceId: existing.id,
          actorUserId: params.actor.id,
          note: `Returned item received in good condition for ${order.orderNumber}`,
        });
      }
      if (restockTargets.length > 0) {
        restockedAt = now;
      }
    }

    // Task 2.4: Exchange holds/deducts replacement size and creates a linked ৳0 order
    if (params.status === "exchanged" && !exchangeOrderId) {
      if (existing.type !== "exchange") {
        throw new OrderError("Only exchange requests can be marked as exchanged.", 400);
      }
      if (requestedItems.length === 0) {
        throw new OrderError("No exchange items with replacement sizes were specified.", 400);
      }

      const replacementLines: {
        productId: string | null;
        variantId: string;
        productName: string;
        sku: string;
        size: string;
        color: string;
        image: string | null;
        quantity: number;
      }[] = [];

      for (const ri of requestedItems) {
        const origLine = orderLines.find((li) => li.id === ri.orderItemId);
        if (!origLine || !origLine.productId) {
          throw new OrderError("Original product line for exchange is missing.", 400);
        }
        const targetSize = ri.exchangeSize?.trim().toUpperCase();
        if (!targetSize) {
          throw new OrderError(
            `Replacement size is missing for ${origLine.productNameSnapshot}.`,
            400,
          );
        }
        const replacementVariant = db
          .select()
          .from(productVariants)
          .where(
            and(
              eq(productVariants.productId, origLine.productId),
              eq(productVariants.size, targetSize),
              eq(productVariants.isActive, true),
            ),
          )
          .get();

        if (!replacementVariant) {
          throw new OrderError(
            `Replacement size ${targetSize} is not available for ${origLine.productNameSnapshot}.`,
            400,
          );
        }

        replacementLines.push({
          productId: origLine.productId,
          variantId: replacementVariant.id,
          productName: origLine.productNameSnapshot,
          sku: replacementVariant.sku,
          size: replacementVariant.size,
          color: replacementVariant.color,
          image: origLine.imageSnapshot,
          quantity: ri.quantity,
        });
      }

      const newOrderId = crypto.randomUUID();
      let newOrderNumber = "";
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateOrderNumber(new Date());
        const clash = db
          .select({ id: orders.id })
          .from(orders)
          .where(eq(orders.orderNumber, candidate))
          .get();
        if (!clash) {
          newOrderNumber = candidate;
          break;
        }
      }
      if (!newOrderNumber) {
        throw new OrderError("Could not allocate exchange order number.", 503);
      }

      for (const rep of replacementLines) {
        deductVariantStockWithinTx(db, {
          variantId: rep.variantId,
          quantity: rep.quantity,
          reason: "exchange_deduction",
          referenceId: newOrderId,
          actorUserId: params.actor.id,
          note: `Exchange replacement ${newOrderNumber} for ${order.orderNumber}`,
        });
      }

      db.insert(orders)
        .values({
          id: newOrderId,
          orderNumber: newOrderNumber,
          idempotencyKey: `exch_${existing.id}`,
          userId: order.userId,
          customerEmail: order.customerEmail,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          status: "processing",
          paymentStatus: "paid",
          fulfillmentStatus: "unfulfilled",
          paymentMethodCode: "exchange",
          paymentMethodName: "Size Exchange",
          paymentReference: null,
          shippingZoneId: order.shippingZoneId,
          shippingMethodName: order.shippingMethodName,
          shippingAddressJson: order.shippingAddressJson,
          currency: order.currency,
          subtotalMinor: 0,
          discountMinor: 0,
          shippingMinor: 0,
          taxMinor: 0,
          giftCardCode: null,
          giftCardMinor: 0,
          giftCardRefundedMinor: 0,
          loyaltyPointsRedeemed: 0,
          loyaltyDiscountMinor: 0,
          loyaltyPointsPending: 0,
          loyaltyPointsAwardedAt: null,
          benefitsReversedAt: null,
          deliveredAt: null,
          exchangeOfOrderId: order.id,
          refundedMinor: 0,
          totalMinor: 0,
          couponCode: null,
          customerNote: `Exchange replacement for ${order.orderNumber}`,
          restockedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      for (const rep of replacementLines) {
        db.insert(orderItems)
          .values({
            id: crypto.randomUUID(),
            orderId: newOrderId,
            productId: rep.productId,
            variantId: rep.variantId,
            productNameSnapshot: rep.productName,
            skuSnapshot: rep.sku,
            sizeSnapshot: rep.size,
            colorSnapshot: rep.color,
            imageSnapshot: rep.image,
            unitPriceMinor: 0,
            quantity: rep.quantity,
            lineTotalMinor: 0,
          })
          .run();
      }

      db.insert(orderEvents)
        .values({
          id: crypto.randomUUID(),
          orderId: newOrderId,
          type: "created",
          message: `৳0 exchange replacement order created from ${order.orderNumber}.`,
          visibleToCustomer: true,
          actorUserId: params.actor.id,
          createdAt: now,
        })
        .run();

      exchangeOrderId = newOrderId;
      exchangeOrderNumber = newOrderNumber;
    }

    if (
      params.status === "received" ||
      params.status === "refunded" ||
      params.status === "exchanged"
    ) {
      db.update(orders)
        .set({ fulfillmentStatus: "returned", updatedAt: now })
        .where(eq(orders.id, order.id))
        .run();
    }

    db.update(returnRequests)
      .set({
        status: params.status,
        resolutionNote:
          params.resolutionNote !== undefined
            ? params.resolutionNote?.trim() || null
            : existing.resolutionNote,
        restockedAt,
        exchangeOrderId,
        updatedAt: now,
      })
      .where(eq(returnRequests.id, existing.id))
      .run();
  }).immediate();

  // Step 2: Optional refund (stock already handled above so don't double-restock!)
  if (params.issueRefundMinor && params.issueRefundMinor > 0) {
    recordOrderRefund({
      orderId: order.id,
      amountMinor: params.issueRefundMinor,
      reason: `Return #${existing.id.slice(0, 8)}: ${params.resolutionNote?.trim() || existing.reason}`,
      restockItems: undefined,
      restockAll: false,
      actor: params.actor,
    });
    refundRecordedMinor += params.issueRefundMinor;
    db.update(returnRequests)
      .set({ refundAmountMinor: refundRecordedMinor, updatedAt: new Date().toISOString() })
      .where(eq(returnRequests.id, existing.id))
      .run();
  }

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "return_update",
      message: `Return/exchange request marked as ${params.status}.${exchangeOrderNumber ? ` Replacement order ${exchangeOrderNumber} created.` : ""}${params.resolutionNote ? ` ${params.resolutionNote.trim()}` : ""}`,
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
    summary: `Updated return for ${order.orderNumber} to ${params.status}${exchangeOrderNumber ? ` (exchange ${exchangeOrderNumber})` : ""}`,
  });

  void sendOrderLifecycleNotification({
    eventKey: "return_updated",
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    orderId: order.id,
    variables: {
      customerName: order.customerName,
      orderNumber: order.orderNumber,
      returnType: existing.type,
      returnStatus: params.status,
      resolutionNote: params.resolutionNote?.trim() || "Updated by DRIP 4 support.",
    },
  });

  return db.select().from(returnRequests).where(eq(returnRequests.id, existing.id)).get()!;
}
