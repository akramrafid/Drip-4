import crypto from "node:crypto";
import { and, eq, lte, ne, sql } from "drizzle-orm";
import { getDb, getSqlite, type AppDb } from "@/db";
import { productVariants, stockMovements, stockReservations } from "@/db/schema";

export class InventoryError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export type StockDeductionReason =
  | "order_deduction"
  | "order_reopen_deduction"
  | "exchange_deduction";

export type StockRestockReason =
  | "order_cancel_restock"
  | "order_refund_restock"
  | "order_failed_restock"
  | "order_expired_restock"
  | "return_restock"
  | "return_received_restock";

export function deductVariantStockWithinTx(
  db: AppDb,
  input: {
    variantId: string;
    quantity: number;
    reason: StockDeductionReason;
    referenceId: string;
    actorUserId?: string | null;
    reservationSessionKey?: string | null;
    note?: string;
  },
): { balanceAfter: number; lowStockTriggered: boolean; sku: string; lowStockThreshold: number } {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new InventoryError("Quantity must be a positive integer.", 400);
  }

  const now = new Date().toISOString();
  // Clean up expired reservations before checking availability
  db.delete(stockReservations).where(lte(stockReservations.expiresAt, now)).run();

  const variant = db
    .select()
    .from(productVariants)
    .where(eq(productVariants.id, input.variantId))
    .get();

  if (!variant || !variant.isActive) {
    throw new InventoryError("Selected garment variant is no longer available.", 404);
  }

  const reservedByOthers = getReservedQuantityByOthersWithinTx(
    db,
    input.variantId,
    input.reservationSessionKey ?? null,
    now,
  );
  const availableForSession = variant.stockQuantity - reservedByOthers;

  if (!variant.allowBackorder && availableForSession < input.quantity) {
    throw new InventoryError(
      `Insufficient stock for SKU ${variant.sku} (only ${Math.max(0, availableForSession)} available right now).`,
      409,
    );
  }

  const nextBalance = variant.stockQuantity - input.quantity;

  // Atomic conditional guard against negative stock when backorder is disabled
  const updateResult = variant.allowBackorder
    ? db
        .update(productVariants)
        .set({
          stockQuantity: sql`${productVariants.stockQuantity} - ${input.quantity}`,
          updatedAt: now,
        })
        .where(eq(productVariants.id, input.variantId))
        .run()
    : db
        .update(productVariants)
        .set({
          stockQuantity: sql`${productVariants.stockQuantity} - ${input.quantity}`,
          updatedAt: now,
        })
        .where(
          sql`${productVariants.id} = ${input.variantId} AND ${productVariants.stockQuantity} >= ${input.quantity}`,
        )
        .run();

  if (updateResult.changes !== 1) {
    throw new InventoryError(
      `Insufficient stock for SKU ${variant.sku} during concurrent checkout.`,
      409,
    );
  }

  if (input.reservationSessionKey) {
    db.delete(stockReservations)
      .where(
        and(
          eq(stockReservations.variantId, input.variantId),
          eq(stockReservations.sessionKey, input.reservationSessionKey),
        ),
      )
      .run();
  }

  db.insert(stockMovements)
    .values({
      id: crypto.randomUUID(),
      variantId: input.variantId,
      delta: -input.quantity,
      balanceAfter: nextBalance,
      reason: input.reason,
      referenceType: "order",
      referenceId: input.referenceId,
      note: input.note ?? null,
      actorUserId: input.actorUserId ?? null,
      createdAt: now,
    })
    .run();

  return {
    balanceAfter: nextBalance,
    lowStockTriggered: nextBalance <= variant.lowStockThreshold,
    sku: variant.sku,
    lowStockThreshold: variant.lowStockThreshold,
  };
}

export function getReservedQuantityByOthersWithinTx(
  db: AppDb,
  variantId: string,
  excludeSessionKey: string | null,
  nowIso = new Date().toISOString(),
): number {
  const rows = excludeSessionKey
    ? db
        .select({ quantity: stockReservations.quantity, expiresAt: stockReservations.expiresAt })
        .from(stockReservations)
        .where(
          and(
            eq(stockReservations.variantId, variantId),
            ne(stockReservations.sessionKey, excludeSessionKey),
          ),
        )
        .all()
    : db
        .select({ quantity: stockReservations.quantity, expiresAt: stockReservations.expiresAt })
        .from(stockReservations)
        .where(eq(stockReservations.variantId, variantId))
        .all();

  return rows
    .filter((r) => r.expiresAt > nowIso)
    .reduce((sum, r) => sum + r.quantity, 0);
}

export function releaseExpiredReservations(nowIso = new Date().toISOString()): number {
  const db = getDb();
  const res = db.delete(stockReservations).where(lte(stockReservations.expiresAt, nowIso)).run();
  return res.changes;
}

export function reserveStockForSession(params: {
  sessionKey: string;
  items: { variantId: string; quantity: number }[];
  ttlMinutes?: number;
  now?: Date;
}): { expiresAt: string; reservedCount: number } {
  const ttlMin = Math.max(1, Math.min(60, params.ttlMinutes ?? 15));
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ttlMin * 60 * 1000).toISOString();

  const sqlite = getSqlite();
  const db = getDb();

  return sqlite
    .transaction(() => {
      db.delete(stockReservations).where(lte(stockReservations.expiresAt, nowIso)).run();
      db.delete(stockReservations).where(eq(stockReservations.sessionKey, params.sessionKey)).run();

      let reservedCount = 0;
      for (const item of params.items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) continue;
        const variant = db
          .select()
          .from(productVariants)
          .where(eq(productVariants.id, item.variantId))
          .get();
        if (!variant || !variant.isActive) {
          throw new InventoryError("Selected item is unavailable for reservation.", 404);
        }
        const reservedByOthers = getReservedQuantityByOthersWithinTx(
          db,
          variant.id,
          params.sessionKey,
          nowIso,
        );
        const available = variant.stockQuantity - reservedByOthers;
        if (!variant.allowBackorder && available < item.quantity) {
          throw new InventoryError(
            `Only ${Math.max(0, available)} units of ${variant.sku} are currently available to reserve.`,
            409,
          );
        }
        db.insert(stockReservations)
          .values({
            id: crypto.randomUUID(),
            variantId: variant.id,
            sessionKey: params.sessionKey,
            quantity: item.quantity,
            expiresAt,
            createdAt: nowIso,
          })
          .run();
        reservedCount += item.quantity;
      }

      return { expiresAt, reservedCount };
    })
    .immediate();
}

export function listActiveStockReservations() {
  const nowIso = new Date().toISOString();
  releaseExpiredReservations(nowIso);
  const db = getDb();
  return db.select().from(stockReservations).all();
}

export function restoreVariantStockWithinTx(
  db: AppDb,
  input: {
    variantId: string;
    quantity: number;
    reason: StockRestockReason;
    referenceId: string;
    actorUserId?: string | null;
    note?: string;
  },
): { balanceAfter: number } | null {
  const variant = db
    .select()
    .from(productVariants)
    .where(eq(productVariants.id, input.variantId))
    .get();
  if (!variant) return null;

  const now = new Date().toISOString();
  const nextBalance = variant.stockQuantity + input.quantity;

  db.update(productVariants)
    .set({
      stockQuantity: nextBalance,
      updatedAt: now,
    })
    .where(eq(productVariants.id, input.variantId))
    .run();

  db.insert(stockMovements)
    .values({
      id: crypto.randomUUID(),
      variantId: input.variantId,
      delta: input.quantity,
      balanceAfter: nextBalance,
      reason: input.reason,
      referenceType: "order",
      referenceId: input.referenceId,
      note: input.note ?? null,
      actorUserId: input.actorUserId ?? null,
      createdAt: now,
    })
    .run();

  return { balanceAfter: nextBalance };
}

/**
 * Manual admin stock adjustment inside a BEGIN IMMEDIATE transaction.
 */
export function adjustVariantStock(input: {
  variantId: string;
  delta: number;
  note?: string;
  actorUserId?: string | null;
}): { variantId: string; sku: string; balanceAfter: number } {
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    throw new InventoryError("Stock delta must be a non-zero integer.", 400);
  }
  const sqlite = getSqlite();
  const db = getDb();

  const tx = sqlite.transaction(() => {
    const variant = db
      .select()
      .from(productVariants)
      .where(eq(productVariants.id, input.variantId))
      .get();
    if (!variant) {
      throw new InventoryError("Variant not found.", 404);
    }
    const nextBalance = variant.stockQuantity + input.delta;
    if (nextBalance < 0) {
      throw new InventoryError(
        `Adjustment would make stock negative (current: ${variant.stockQuantity}).`,
        400,
      );
    }
    const now = new Date().toISOString();
    db.update(productVariants)
      .set({ stockQuantity: nextBalance, updatedAt: now })
      .where(eq(productVariants.id, variant.id))
      .run();

    db.insert(stockMovements)
      .values({
        id: crypto.randomUUID(),
        variantId: variant.id,
        delta: input.delta,
        balanceAfter: nextBalance,
        reason: "manual_adjustment",
        referenceType: "admin",
        referenceId: input.actorUserId ?? null,
        note: input.note?.trim() || "Manual inventory adjustment",
        actorUserId: input.actorUserId ?? null,
        createdAt: now,
      })
      .run();

    return { variantId: variant.id, sku: variant.sku, balanceAfter: nextBalance };
  });

  return tx.immediate();
}
