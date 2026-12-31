import crypto from "node:crypto";
import { and, asc, desc, eq, notInArray, sql } from "drizzle-orm";
import { getDb, getSqlite, type AppDb } from "@/db";
import {
  couponRedemptions,
  coupons,
  giftCards,
  giftCardTransactions,
  loyaltyLedger,
  orders,
} from "@/db/schema";
import { ensureSeededOnce, getStoreSettingsMap } from "./catalog-service";
import { parseDhakaBoundaryDate } from "./dates";
import { isFeatureEnabled } from "./feature-flags";
import { validateCouponEligibility } from "./pricing";

export class PromotionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function listCoupons() {
  ensureSeededOnce();
  const db = getDb();
  return db.select().from(coupons).orderBy(desc(coupons.createdAt)).all();
}

export interface UpsertCouponInput {
  code: string;
  description?: string | null;
  type: "percentage" | "fixed_cart" | "free_shipping";
  value: number;
  minOrderMinor?: number;
  maxDiscountMinor?: number | null;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  firstPurchaseOnly?: boolean;
  applicableCategoryIds?: string[];
  applicableProductIds?: string[];
  startsAt?: string | null;
  expiresAt?: string | null;
  isActive?: boolean;
}

export function createCoupon(input: UpsertCouponInput) {
  const db = getDb();
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    throw new PromotionError("Coupon code must be 3–32 letters, digits, hyphens, or underscores.");
  }
  const dup = db.select({ id: coupons.id }).from(coupons).where(eq(coupons.code, code)).get();
  if (dup) {
    throw new PromotionError(`Coupon code "${code}" already exists.`, 409);
  }
  if (input.type === "percentage" && (input.value <= 0 || input.value > 10000)) {
    throw new PromotionError("Percentage coupon value must be between 1 and 10000 bps (0.01%–100%).");
  }
  if (input.type === "fixed_cart" && input.value <= 0) {
    throw new PromotionError("Fixed coupon value must be greater than zero.");
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.insert(coupons)
    .values({
      id,
      code,
      description: input.description?.trim() || null,
      type: input.type,
      value: input.type === "free_shipping" ? 0 : input.value,
      minOrderMinor: input.minOrderMinor ?? 0,
      maxDiscountMinor: input.maxDiscountMinor ?? null,
      usageLimit: input.usageLimit ?? null,
      perCustomerLimit: input.perCustomerLimit ?? null,
      firstPurchaseOnly: input.firstPurchaseOnly ?? false,
      applicableCategoryIdsJson: JSON.stringify(input.applicableCategoryIds ?? []),
      applicableProductIdsJson: JSON.stringify(input.applicableProductIds ?? []),
      usageCount: 0,
      startsAt: input.startsAt || null,
      expiresAt: input.expiresAt || null,
      isActive: input.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return db.select().from(coupons).where(eq(coupons.id, id)).get()!;
}

export function updateCoupon(id: string, patch: Partial<UpsertCouponInput>) {
  const db = getDb();
  const existing = db.select().from(coupons).where(eq(coupons.id, id)).get();
  if (!existing) throw new PromotionError("Coupon not found.", 404);
  const now = new Date().toISOString();
  const nextCode = patch.code !== undefined ? patch.code.trim().toUpperCase() : existing.code;

  db.update(coupons)
    .set({
      code: nextCode,
      description:
        patch.description !== undefined ? patch.description?.trim() || null : existing.description,
      type: patch.type ?? existing.type,
      value: patch.value !== undefined ? patch.value : existing.value,
      minOrderMinor:
        patch.minOrderMinor !== undefined ? patch.minOrderMinor : existing.minOrderMinor,
      maxDiscountMinor:
        patch.maxDiscountMinor !== undefined ? patch.maxDiscountMinor : existing.maxDiscountMinor,
      usageLimit: patch.usageLimit !== undefined ? patch.usageLimit : existing.usageLimit,
      perCustomerLimit:
        patch.perCustomerLimit !== undefined ? patch.perCustomerLimit : existing.perCustomerLimit,
      firstPurchaseOnly:
        patch.firstPurchaseOnly !== undefined
          ? patch.firstPurchaseOnly
          : existing.firstPurchaseOnly,
      applicableCategoryIdsJson:
        patch.applicableCategoryIds !== undefined
          ? JSON.stringify(patch.applicableCategoryIds)
          : existing.applicableCategoryIdsJson,
      applicableProductIdsJson:
        patch.applicableProductIds !== undefined
          ? JSON.stringify(patch.applicableProductIds)
          : existing.applicableProductIdsJson,
      startsAt: patch.startsAt !== undefined ? patch.startsAt || null : existing.startsAt,
      expiresAt: patch.expiresAt !== undefined ? patch.expiresAt || null : existing.expiresAt,
      isActive: patch.isActive !== undefined ? patch.isActive : existing.isActive,
      updatedAt: now,
    })
    .where(eq(coupons.id, id))
    .run();

  return db.select().from(coupons).where(eq(coupons.id, id)).get()!;
}

export function deleteCoupon(id: string) {
  const db = getDb();
  const existing = db.select().from(coupons).where(eq(coupons.id, id)).get();
  if (!existing) throw new PromotionError("Coupon not found.", 404);
  db.delete(coupons).where(eq(coupons.id, id)).run();
}

export interface ScopedLineForCoupon {
  productId: string;
  categoryId: string;
  lineTotalMinor: number;
}

/**
 * Validates full coupon eligibility including category/product scoping, per-customer usage limits,
 * and first-purchase-only rules. Returns the eligible subtotal in minor units.
 */
export function resolveCouponForCheckout(params: {
  code: string;
  lines: ScopedLineForCoupon[];
  customerEmail?: string | null;
  userId?: string | null;
  now?: Date;
}) {
  if (!isFeatureEnabled("coupons_enabled", true)) {
    throw new PromotionError("Coupons are currently disabled.", 400);
  }
  const db = getDb();
  const normalized = params.code.trim().toUpperCase();
  const coupon = db.select().from(coupons).where(eq(coupons.code, normalized)).get();
  if (!coupon) {
    throw new PromotionError(`Coupon "${normalized}" does not exist.`, 400);
  }

  const totalSubtotal = params.lines.reduce((s, l) => s + l.lineTotalMinor, 0);
  const basic = validateCouponEligibility(coupon, totalSubtotal, params.now ?? new Date());
  if (!basic.valid) {
    throw new PromotionError(basic.reason || "Coupon is invalid.", 400);
  }

  let allowedCategories: string[] = [];
  let allowedProducts: string[] = [];
  try {
    allowedCategories = JSON.parse(coupon.applicableCategoryIdsJson);
  } catch {
    allowedCategories = [];
  }
  try {
    allowedProducts = JSON.parse(coupon.applicableProductIdsJson);
  } catch {
    allowedProducts = [];
  }

  const hasScope = allowedCategories.length > 0 || allowedProducts.length > 0;
  const eligibleSubtotalMinor = hasScope
    ? params.lines
        .filter(
          (l) =>
            allowedProducts.includes(l.productId) ||
            allowedCategories.includes(l.categoryId),
        )
        .reduce((s, l) => s + l.lineTotalMinor, 0)
    : totalSubtotal;

  if (hasScope && eligibleSubtotalMinor <= 0) {
    throw new PromotionError(
      `Coupon "${normalized}" does not apply to the items in your bag.`,
      400,
    );
  }

  const normalizedEmail = params.customerEmail?.trim().toLowerCase() || null;

  if (coupon.perCustomerLimit !== null && normalizedEmail) {
    const priorRedemptions = db
      .select({ count: sql<number>`count(*)` })
      .from(couponRedemptions)
      .where(
        and(
          eq(couponRedemptions.couponId, coupon.id),
          eq(couponRedemptions.customerEmail, normalizedEmail),
        ),
      )
      .get();
    if ((priorRedemptions?.count ?? 0) >= coupon.perCustomerLimit) {
      throw new PromotionError(
        `You have already reached the per-customer limit for coupon "${normalized}".`,
        400,
      );
    }
  }

  if (coupon.firstPurchaseOnly && (normalizedEmail || params.userId)) {
    const priorOrder = normalizedEmail
      ? db
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.customerEmail, normalizedEmail),
              notInArray(orders.status, ["cancelled", "failed"]),
            ),
          )
          .limit(1)
          .get()
      : db
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.userId, params.userId!),
              notInArray(orders.status, ["cancelled", "failed"]),
            ),
          )
          .limit(1)
          .get();
    if (priorOrder) {
      throw new PromotionError(
        `Coupon "${normalized}" is valid for first-time customers only.`,
        400,
      );
    }
  }

  return { coupon, eligibleSubtotalMinor };
}

// --- Phase 3 Extension: Gift Cards & Store Credit ---

export function listGiftCards() {
  ensureSeededOnce();
  const db = getDb();
  return db.select().from(giftCards).orderBy(desc(giftCards.createdAt)).all();
}

export function issueGiftCard(input: {
  code?: string;
  initialBalanceMinor: number;
  recipientEmail?: string | null;
  recipientName?: string | null;
  note?: string | null;
  expiresAt?: string | null;
  issuedByUserId?: string | null;
}) {
  if (!Number.isInteger(input.initialBalanceMinor) || input.initialBalanceMinor < 100) {
    throw new PromotionError("Gift card value must be at least ৳1.");
  }
  const db = getDb();
  const code = (
    input.code?.trim().toUpperCase() ||
    `D4GC-${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`
  );
  const dup = db.select({ id: giftCards.id }).from(giftCards).where(eq(giftCards.code, code)).get();
  if (dup) throw new PromotionError(`Gift card code "${code}" already exists.`, 409);

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const sqlite = getSqlite();

  sqlite.transaction(() => {
    db.insert(giftCards)
      .values({
        id,
        code,
        initialBalanceMinor: input.initialBalanceMinor,
        currentBalanceMinor: input.initialBalanceMinor,
        recipientEmail: input.recipientEmail?.trim().toLowerCase() || null,
        recipientName: input.recipientName?.trim() || null,
        note: input.note?.trim() || null,
        expiresAt: input.expiresAt || null,
        isActive: true,
        issuedByUserId: input.issuedByUserId ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(giftCardTransactions)
      .values({
        id: crypto.randomUUID(),
        giftCardId: id,
        orderId: null,
        deltaMinor: input.initialBalanceMinor,
        balanceAfterMinor: input.initialBalanceMinor,
        note: "Gift card issued",
        createdAt: now,
      })
      .run();
  }).immediate();

  return db.select().from(giftCards).where(eq(giftCards.id, id)).get()!;
}

export function toggleGiftCardActive(id: string, isActive: boolean) {
  const db = getDb();
  const existing = db.select().from(giftCards).where(eq(giftCards.id, id)).get();
  if (!existing) throw new PromotionError("Gift card not found.", 404);
  const now = new Date().toISOString();
  db.update(giftCards).set({ isActive, updatedAt: now }).where(eq(giftCards.id, id)).run();
  return { ...existing, isActive, updatedAt: now };
}

/** The card with this code, also when it is switched off, expired or empty. */
export function findGiftCard(code: string): typeof giftCards.$inferSelect | undefined {
  return getDb()
    .select()
    .from(giftCards)
    .where(eq(giftCards.code, code.trim().toUpperCase()))
    .get();
}

export function validateGiftCardForCheckout(code: string, now = new Date()) {
  if (!isFeatureEnabled("gift_cards_enabled", true)) {
    throw new PromotionError("Gift cards are currently disabled.", 400);
  }
  const normalized = code.trim().toUpperCase();
  const card = findGiftCard(code);
  if (!card || !card.isActive) {
    throw new PromotionError(`Gift card "${normalized}" is invalid or inactive.`, 400);
  }
  const expiresAt = parseDhakaBoundaryDate(card.expiresAt, "end");
  if (expiresAt && expiresAt < now) {
    throw new PromotionError(`Gift card "${normalized}" has expired.`, 400);
  }
  if (card.currentBalanceMinor <= 0) {
    throw new PromotionError(`Gift card "${normalized}" has no remaining balance.`, 400);
  }
  return card;
}

export function deductGiftCardWithinTx(
  db: AppDb,
  params: { giftCardId: string; orderId: string; amountMinor: number; orderNumber: string },
) {
  if (params.amountMinor <= 0) return;
  const card = db.select().from(giftCards).where(eq(giftCards.id, params.giftCardId)).get();
  if (!card || !card.isActive || card.currentBalanceMinor < params.amountMinor) {
    throw new PromotionError("Gift card balance changed during checkout.", 409);
  }
  const now = new Date().toISOString();
  const nextBal = card.currentBalanceMinor - params.amountMinor;
  const res = db
    .update(giftCards)
    .set({
      currentBalanceMinor: sql`${giftCards.currentBalanceMinor} - ${params.amountMinor}`,
      updatedAt: now,
    })
    .where(
      sql`${giftCards.id} = ${params.giftCardId} AND ${giftCards.currentBalanceMinor} >= ${params.amountMinor}`,
    )
    .run();

  if (res.changes !== 1) {
    throw new PromotionError("Gift card balance was redeemed concurrently.", 409);
  }

  db.insert(giftCardTransactions)
    .values({
      id: crypto.randomUUID(),
      giftCardId: params.giftCardId,
      orderId: params.orderId,
      deltaMinor: -params.amountMinor,
      balanceAfterMinor: nextBal,
      note: `Redeemed on order ${params.orderNumber}`,
      createdAt: now,
    })
    .run();
}

export function creditGiftCardWithinTx(
  db: AppDb,
  params: { giftCardCode: string; orderId: string; amountMinor: number; note: string },
): boolean {
  if (params.amountMinor <= 0) return false;
  const normalized = params.giftCardCode.trim().toUpperCase();
  const card = db.select().from(giftCards).where(eq(giftCards.code, normalized)).get();
  if (!card) return false;
  const now = new Date().toISOString();
  const nextBal = card.currentBalanceMinor + params.amountMinor;
  db.update(giftCards)
    .set({
      currentBalanceMinor: sql`${giftCards.currentBalanceMinor} + ${params.amountMinor}`,
      updatedAt: now,
    })
    .where(eq(giftCards.id, card.id))
    .run();

  db.insert(giftCardTransactions)
    .values({
      id: crypto.randomUUID(),
      giftCardId: card.id,
      orderId: params.orderId,
      deltaMinor: params.amountMinor,
      balanceAfterMinor: nextBal,
      note: params.note,
      createdAt: now,
    })
    .run();
  return true;
}

// --- Phase 3 Extension: Customer Loyalty Points ---

export function getLoyaltyConfig() {
  const settings = getStoreSettingsMap();
  const earnBdtPerPoint = Math.max(1, Number(settings.loyalty_earn_bdt_per_point || 100));
  const pointValueMinor = Math.max(1, Number(settings.loyalty_point_value_minor || 100));
  return {
    enabled: isFeatureEnabled("loyalty_points_enabled", true),
    earnBdtPerPoint,
    pointValueMinor,
  };
}

export function getUserLoyaltyBalance(userId: string): {
  balance: number;
  pointValueMinor: number;
  enabled: boolean;
  history: (typeof loyaltyLedger.$inferSelect)[];
} {
  const db = getDb();
  const cfg = getLoyaltyConfig();
  const history = db
    .select()
    .from(loyaltyLedger)
    .where(eq(loyaltyLedger.userId, userId))
    .orderBy(desc(loyaltyLedger.createdAt), asc(loyaltyLedger.id))
    .limit(50)
    .all();
  const sumRow = db
    .select({ total: sql<number>`coalesce(sum(${loyaltyLedger.pointsDelta}), 0)` })
    .from(loyaltyLedger)
    .where(eq(loyaltyLedger.userId, userId))
    .get();
  return {
    balance: Math.max(0, Number(sumRow?.total ?? 0)),
    pointValueMinor: cfg.pointValueMinor,
    enabled: cfg.enabled,
    history,
  };
}

export function applyLoyaltyDeltaWithinTx(
  db: AppDb,
  params: {
    userId: string;
    orderId?: string | null;
    pointsDelta: number;
    reason: string;
    allowClampToZero?: boolean;
  },
) {
  if (!Number.isInteger(params.pointsDelta) || params.pointsDelta === 0) return 0;
  const sumRow = db
    .select({ total: sql<number>`coalesce(sum(${loyaltyLedger.pointsDelta}), 0)` })
    .from(loyaltyLedger)
    .where(eq(loyaltyLedger.userId, params.userId))
    .get();
  const current = Math.max(0, Number(sumRow?.total ?? 0));
  let effectiveDelta = params.pointsDelta;
  let nextBalance = current + effectiveDelta;
  if (nextBalance < 0) {
    if (params.allowClampToZero) {
      effectiveDelta = -current;
      nextBalance = 0;
      if (effectiveDelta === 0) return 0;
    } else {
      throw new PromotionError(`Insufficient loyalty points (available: ${current}).`, 400);
    }
  }
  db.insert(loyaltyLedger)
    .values({
      id: crypto.randomUUID(),
      userId: params.userId,
      orderId: params.orderId ?? null,
      pointsDelta: effectiveDelta,
      balanceAfter: nextBalance,
      reason: params.reason,
      createdAt: new Date().toISOString(),
    })
    .run();
  return nextBalance;
}
