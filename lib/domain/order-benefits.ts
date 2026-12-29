import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import {
  couponRedemptions,
  coupons,
  orderEvents,
  orderItems,
  orders,
} from "@/db/schema";
import { restoreVariantStockWithinTx, type StockRestockReason } from "./inventory";
import {
  applyLoyaltyDeltaWithinTx,
  creditGiftCardWithinTx,
} from "./promotions-service";

/**
 * Idempotently restores all stock lines for an order if not already restocked.
 */
export function restoreOrderStockWithinTx(
  db: AppDb,
  params: {
    orderId: string;
    reason: StockRestockReason;
    actorUserId?: string | null;
    note?: string;
  },
): boolean {
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order || order.restockedAt) return false;

  const items = db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .all();

  const now = new Date().toISOString();
  for (const item of items) {
    if (!item.variantId) continue;
    restoreVariantStockWithinTx(db, {
      variantId: item.variantId,
      quantity: item.quantity,
      reason: params.reason,
      referenceId: order.id,
      actorUserId: params.actorUserId ?? null,
      note: params.note ?? `Restocked from order ${order.orderNumber}`,
    });
  }

  db.update(orders)
    .set({ restockedAt: now, updatedAt: now })
    .where(eq(orders.id, order.id))
    .run();

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "status_change",
      message: `Inventory automatically restored for ${order.orderNumber}.`,
      visibleToCustomer: false,
      actorUserId: params.actorUserId ?? null,
      createdAt: now,
    })
    .run();

  return true;
}

/**
 * Task 2.1: Reverses all benefits associated with an order in a single idempotent step:
 *  - Remaining un-refunded gift card money returned to the gift card
 *  - Coupon redemption row removed & coupon usageCount decremented
 *  - Redeemed loyalty points returned to the customer
 *  - Earned loyalty points (if already awarded) clawed back
 *
 * Running this function twice on the same order changes nothing the second time.
 */
export function reverseOrderBenefitsWithinTx(
  db: AppDb,
  params: {
    orderId: string;
    reason: string;
    actorUserId?: string | null;
  },
): { reversed: boolean; giftCardRestoredMinor: number } {
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order || order.benefitsReversedAt) {
    return { reversed: false, giftCardRestoredMinor: 0 };
  }

  const now = new Date().toISOString();

  // 1. Gift card balance reversal (only the portion not already refunded via refunds table)
  let giftCardRestoredMinor = 0;
  const remainingGcMinor = Math.max(0, order.giftCardMinor - order.giftCardRefundedMinor);
  if (order.giftCardCode && remainingGcMinor > 0) {
    const credited = creditGiftCardWithinTx(db, {
      giftCardCode: order.giftCardCode,
      orderId: order.id,
      amountMinor: remainingGcMinor,
      note: `Reversed (${params.reason}) from order ${order.orderNumber}`,
    });
    if (credited) {
      giftCardRestoredMinor = remainingGcMinor;
    }
  }

  // 2. Coupon redemption removal + usageCount decrement
  const redemptions = db
    .select()
    .from(couponRedemptions)
    .where(eq(couponRedemptions.orderId, order.id))
    .all();

  if (redemptions.length > 0) {
    const countByCoupon = new Map<string, number>();
    for (const r of redemptions) {
      countByCoupon.set(r.couponId, (countByCoupon.get(r.couponId) ?? 0) + 1);
    }
    db.delete(couponRedemptions).where(eq(couponRedemptions.orderId, order.id)).run();
    for (const [couponId, count] of countByCoupon.entries()) {
      db.update(coupons)
        .set({
          usageCount: sql`max(0, ${coupons.usageCount} - ${count})`,
          updatedAt: now,
        })
        .where(eq(coupons.id, couponId))
        .run();
    }
  }

  // 3. Return redeemed loyalty points
  if (order.userId && order.loyaltyPointsRedeemed > 0) {
    applyLoyaltyDeltaWithinTx(db, {
      userId: order.userId,
      orderId: order.id,
      pointsDelta: order.loyaltyPointsRedeemed,
      reason: `Returned redeemed points (${params.reason}) from order ${order.orderNumber}`,
    });
  }

  // 4. Reverse earned loyalty points if they were already awarded
  if (order.userId && order.loyaltyPointsAwardedAt && order.loyaltyPointsPending > 0) {
    applyLoyaltyDeltaWithinTx(db, {
      userId: order.userId,
      orderId: order.id,
      pointsDelta: -order.loyaltyPointsPending,
      reason: `Reversed earned points (${params.reason}) from order ${order.orderNumber}`,
      allowClampToZero: true,
    });
  }

  db.update(orders)
    .set({
      benefitsReversedAt: now,
      giftCardRefundedMinor: order.giftCardRefundedMinor + giftCardRestoredMinor,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id))
    .run();

  return { reversed: true, giftCardRestoredMinor };
}

/**
 * Task 2.2: Awards pending loyalty points ONCE when the order is both delivered (or completed) and paid.
 */
export function maybeAwardOrderLoyaltyPointsWithinTx(
  db: AppDb,
  orderId: string,
): number {
  const order = db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!order) return 0;
  if (!order.userId || order.loyaltyPointsPending <= 0) return 0;
  if (order.loyaltyPointsAwardedAt || order.benefitsReversedAt) return 0;
  if (order.status === "cancelled" || order.status === "failed" || order.status === "refunded") {
    return 0;
  }

  const isDelivered =
    order.fulfillmentStatus === "delivered" ||
    order.status === "completed" ||
    Boolean(order.deliveredAt);
  const isPaid = order.paymentStatus === "paid";

  if (!isDelivered || !isPaid) return 0;

  const now = new Date().toISOString();
  applyLoyaltyDeltaWithinTx(db, {
    userId: order.userId,
    orderId: order.id,
    pointsDelta: order.loyaltyPointsPending,
    reason: `Earned from delivered order ${order.orderNumber}`,
  });

  db.update(orders)
    .set({
      loyaltyPointsAwardedAt: now,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id))
    .run();

  return order.loyaltyPointsPending;
}
