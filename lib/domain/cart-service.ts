import crypto from "node:crypto";
import { and, asc, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { cartItems, carts, products, productVariants } from "@/db/schema";
import { ensureSeededOnce } from "./catalog-service";
import { getEffectiveVariantPriceMinor } from "./pricing";

export interface HydratedCartLine {
  itemId: string;
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  sku: string;
  size: string;
  color: string;
  image: string | null;
  unitPriceMinor: number;
  lineTotalMinor: number;
  quantity: number;
  stockQuantity: number;
  allowBackorder: boolean;
  availableSizes: { variantId: string; size: string; inStock: boolean }[];
}

export interface HydratedCart {
  cartId: string;
  guestToken: string | null;
  couponCode: string | null;
  itemCount: number;
  subtotalMinor: number;
  items: HydratedCartLine[];
}

export function emptyHydratedCart(): HydratedCart {
  return {
    cartId: "",
    guestToken: null,
    couponCode: null,
    itemCount: 0,
    subtotalMinor: 0,
    items: [],
  };
}

/**
 * Looks up an existing cart WITHOUT creating a database row.
 * Used by GET /api/cart so passive visitors do not pollute the carts table.
 */
export function getExistingCart(identity: {
  userId?: string | null;
  guestToken?: string | null;
}): { cartId: string; guestToken: string | null } | null {
  ensureSeededOnce();
  const db = getDb();

  if (identity.userId) {
    const existing = db
      .select({ id: carts.id, guestToken: carts.guestToken })
      .from(carts)
      .where(eq(carts.userId, identity.userId))
      .get();
    if (existing) {
      return { cartId: existing.id, guestToken: existing.guestToken };
    }
  }

  if (identity.guestToken) {
    const existing = db
      .select({ id: carts.id, guestToken: carts.guestToken })
      .from(carts)
      .where(eq(carts.guestToken, identity.guestToken))
      .get();
    if (existing) {
      return { cartId: existing.id, guestToken: existing.guestToken };
    }
  }

  return null;
}

/**
 * Deletes empty guest carts older than 24h and abandoned guest carts older than `maxAgeDays`.
 */
export function cleanupStaleGuestCarts(options?: {
  emptyMaxAgeHours?: number;
  maxAgeDays?: number;
  now?: Date;
}): number {
  const db = getDb();
  const now = options?.now ?? new Date();
  const emptyCutoff = new Date(
    now.getTime() - (options?.emptyMaxAgeHours ?? 24) * 60 * 60 * 1000,
  ).toISOString();
  const oldCutoff = new Date(
    now.getTime() - (options?.maxAgeDays ?? 30) * 24 * 60 * 60 * 1000,
  ).toISOString();

  let deleted = 0;

  // 1. Delete guest carts untouched for maxAgeDays
  const expiredRes = db
    .delete(carts)
    .where(and(isNull(carts.userId), lt(carts.updatedAt, oldCutoff)))
    .run();
  deleted += expiredRes.changes;

  // 2. Delete empty guest carts older than emptyMaxAgeHours
  const oldGuestCarts = db
    .select({ id: carts.id })
    .from(carts)
    .where(and(isNull(carts.userId), lt(carts.updatedAt, emptyCutoff)))
    .all();

  for (const row of oldGuestCarts) {
    const hasItem = db
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, row.id))
      .limit(1)
      .get();
    if (!hasItem) {
      const res = db.delete(carts).where(eq(carts.id, row.id)).run();
      deleted += res.changes;
    }
  }

  return deleted;
}

export function getOrCreateCart(identity: {
  userId?: string | null;
  guestToken?: string | null;
}): { cartId: string; guestToken: string | null; createdGuestToken: string | null } {
  ensureSeededOnce();
  const db = getDb();
  const now = new Date().toISOString();

  if (identity.userId) {
    const existing = db
      .select()
      .from(carts)
      .where(eq(carts.userId, identity.userId))
      .get();
    if (existing) {
      return { cartId: existing.id, guestToken: existing.guestToken, createdGuestToken: null };
    }
    const id = crypto.randomUUID();
    db.insert(carts)
      .values({ id, userId: identity.userId, guestToken: null, createdAt: now, updatedAt: now })
      .run();
    return { cartId: id, guestToken: null, createdGuestToken: null };
  }

  if (identity.guestToken) {
    const existing = db
      .select()
      .from(carts)
      .where(eq(carts.guestToken, identity.guestToken))
      .get();
    if (existing) {
      return { cartId: existing.id, guestToken: existing.guestToken, createdGuestToken: null };
    }
  }

  const newGuestToken = identity.guestToken || crypto.randomBytes(24).toString("hex");
  const id = crypto.randomUUID();
  db.insert(carts)
    .values({ id, userId: null, guestToken: newGuestToken, createdAt: now, updatedAt: now })
    .run();
  return { cartId: id, guestToken: newGuestToken, createdGuestToken: newGuestToken };
}

export function getHydratedCart(cartId: string): HydratedCart {
  const db = getDb();
  const cart = db.select().from(carts).where(eq(carts.id, cartId)).get();
  if (!cart) {
    return {
      cartId,
      guestToken: null,
      couponCode: null,
      itemCount: 0,
      subtotalMinor: 0,
      items: [],
    };
  }

  const rows = db
    .select({
      itemId: cartItems.id,
      quantity: cartItems.quantity,
      variantId: productVariants.id,
      sku: productVariants.sku,
      size: productVariants.size,
      color: productVariants.color,
      variantPriceMinor: productVariants.priceMinor,
      stockQuantity: productVariants.stockQuantity,
      allowBackorder: productVariants.allowBackorder,
      variantActive: productVariants.isActive,
      productId: products.id,
      slug: products.slug,
      name: products.name,
      frontImage: products.frontImage,
      basePriceMinor: products.basePriceMinor,
      salePriceMinor: products.salePriceMinor,
      saleStartsAt: products.saleStartsAt,
      saleEndsAt: products.saleEndsAt,
      productStatus: products.status,
    })
    .from(cartItems)
    .innerJoin(productVariants, eq(cartItems.variantId, productVariants.id))
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(eq(cartItems.cartId, cartId))
    .all();

  const productIds = Array.from(new Set(rows.map((r) => r.productId)));
  const siblingVariants =
    productIds.length > 0
      ? db
          .select({
            id: productVariants.id,
            productId: productVariants.productId,
            size: productVariants.size,
            stockQuantity: productVariants.stockQuantity,
            allowBackorder: productVariants.allowBackorder,
            isActive: productVariants.isActive,
          })
          .from(productVariants)
          .where(inArray(productVariants.productId, productIds))
          .orderBy(asc(productVariants.createdAt))
          .all()
      : [];

  const sizesByProduct = new Map<
    string,
    { variantId: string; size: string; inStock: boolean }[]
  >();
  for (const sv of siblingVariants) {
    if (!sv.isActive) continue;
    const arr = sizesByProduct.get(sv.productId) ?? [];
    arr.push({
      variantId: sv.id,
      size: sv.size,
      inStock: sv.stockQuantity > 0 || sv.allowBackorder,
    });
    sizesByProduct.set(sv.productId, arr);
  }

  const now = new Date();
  const items: HydratedCartLine[] = [];
  for (const r of rows) {
    if (!r.variantActive || r.productStatus !== "published") continue;
    const unitPriceMinor = getEffectiveVariantPriceMinor(
      {
        basePriceMinor: r.basePriceMinor,
        salePriceMinor: r.salePriceMinor,
        saleStartsAt: r.saleStartsAt,
        saleEndsAt: r.saleEndsAt,
      },
      r.variantPriceMinor,
      now,
    );
    items.push({
      itemId: r.itemId,
      variantId: r.variantId,
      productId: r.productId,
      slug: r.slug,
      name: r.name,
      sku: r.sku,
      size: r.size,
      color: r.color,
      image: r.frontImage,
      unitPriceMinor,
      lineTotalMinor: unitPriceMinor * r.quantity,
      quantity: r.quantity,
      stockQuantity: r.stockQuantity,
      allowBackorder: r.allowBackorder,
      availableSizes: sizesByProduct.get(r.productId) ?? [
        { variantId: r.variantId, size: r.size, inStock: true },
      ],
    });
  }

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotalMinor = items.reduce((sum, i) => sum + i.lineTotalMinor, 0);

  return {
    cartId: cart.id,
    guestToken: cart.guestToken,
    couponCode: cart.couponCode,
    itemCount,
    subtotalMinor,
    items,
  };
}

export function addOrUpdateCartItem(params: {
  cartId: string;
  variantId: string;
  quantity?: number;
  delta?: number;
}): HydratedCart {
  const db = getDb();
  const variant = db
    .select()
    .from(productVariants)
    .where(eq(productVariants.id, params.variantId))
    .get();

  if (!variant || !variant.isActive) {
    throw new Error("Variant not found or inactive.");
  }

  const existing = db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, params.cartId), eq(cartItems.variantId, params.variantId)))
    .get();

  const nextQty =
    params.quantity !== undefined
      ? params.quantity
      : (existing?.quantity ?? 0) + (params.delta ?? 1);

  const now = new Date().toISOString();

  if (nextQty <= 0) {
    if (existing) {
      db.delete(cartItems).where(eq(cartItems.id, existing.id)).run();
    }
    db.update(carts).set({ updatedAt: now }).where(eq(carts.id, params.cartId)).run();
    return getHydratedCart(params.cartId);
  }

  if (!variant.allowBackorder && nextQty > variant.stockQuantity) {
    throw new Error(`Only ${variant.stockQuantity} in stock for size ${variant.size}.`);
  }

  if (existing) {
    db.update(cartItems)
      .set({ quantity: nextQty, updatedAt: now })
      .where(eq(cartItems.id, existing.id))
      .run();
  } else {
    db.insert(cartItems)
      .values({
        id: crypto.randomUUID(),
        cartId: params.cartId,
        variantId: params.variantId,
        quantity: nextQty,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  db.update(carts).set({ updatedAt: now }).where(eq(carts.id, params.cartId)).run();
  return getHydratedCart(params.cartId);
}

export function clearCartItems(cartId: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.delete(cartItems).where(eq(cartItems.cartId, cartId)).run();
  db.update(carts).set({ couponCode: null, updatedAt: now }).where(eq(carts.id, cartId)).run();
}

/**
 * Safely merges a guest cart into an authenticated user's cart on login/register.
 */
export function mergeGuestCartIntoUserCart(guestToken: string | undefined | null, userId: string): void {
  if (!guestToken) return;
  const sqlite = getSqlite();
  const db = getDb();

  sqlite.transaction(() => {
    const guestCart = db.select().from(carts).where(eq(carts.guestToken, guestToken)).get();
    if (!guestCart) return;

    const userCart = db.select().from(carts).where(eq(carts.userId, userId)).get();
    const now = new Date().toISOString();

    if (!userCart) {
      db.update(carts)
        .set({ userId, guestToken: null, updatedAt: now })
        .where(eq(carts.id, guestCart.id))
        .run();
      return;
    }

    const gItems = db.select().from(cartItems).where(eq(cartItems.cartId, guestCart.id)).all();
    for (const gi of gItems) {
      const variant = db
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, gi.variantId))
        .get();
      if (!variant || !variant.isActive) continue;

      const uItem = db
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.cartId, userCart.id), eq(cartItems.variantId, gi.variantId)))
        .get();

      const combined = (uItem?.quantity ?? 0) + gi.quantity;
      const capped = variant.allowBackorder
        ? combined
        : Math.min(combined, Math.max(0, variant.stockQuantity));

      if (capped <= 0) continue;

      if (uItem) {
        db.update(cartItems)
          .set({ quantity: capped, updatedAt: now })
          .where(eq(cartItems.id, uItem.id))
          .run();
      } else {
        db.insert(cartItems)
          .values({
            id: crypto.randomUUID(),
            cartId: userCart.id,
            variantId: gi.variantId,
            quantity: capped,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      }
    }

    db.delete(carts).where(eq(carts.id, guestCart.id)).run();
    db.update(carts).set({ updatedAt: now }).where(eq(carts.id, userCart.id)).run();
  }).immediate();
}
