import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import { orderEvents, orderItems, orders, products, reviews, wishlists } from "@/db/schema";
import { ensureSeededOnce } from "./catalog-service";
import { isFeatureEnabled } from "./feature-flags";

export class ReviewError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function listApprovedProductReviews(productId: string) {
  const db = getDb();
  const rows = db
    .select({
      id: reviews.id,
      authorName: reviews.authorName,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      verifiedPurchase: reviews.verifiedPurchase,
      adminReply: reviews.adminReply,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "approved")))
    .orderBy(desc(reviews.createdAt))
    .all();

  const count = rows.length;
  const averageRating =
    count > 0
      ? Math.round((rows.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10
      : 0;

  return { reviews: rows, count, averageRating };
}

export function listFeaturedApprovedReviews(limit = 6) {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select({
      id: reviews.id,
      authorName: reviews.authorName,
      rating: reviews.rating,
      body: reviews.body,
      verifiedPurchase: reviews.verifiedPurchase,
      productName: products.name,
    })
    .from(reviews)
    .innerJoin(products, eq(reviews.productId, products.id))
    .where(eq(reviews.status, "approved"))
    .orderBy(desc(reviews.createdAt))
    .limit(limit)
    .all();
}

export function listAllReviewsAdmin(statusFilter?: string) {
  ensureSeededOnce();
  const db = getDb();
  const all = db.select().from(reviews).orderBy(desc(reviews.createdAt)).all();
  const prods = db.select({ id: products.id, name: products.name, slug: products.slug }).from(products).all();
  const prodMap = new Map(prods.map((p) => [p.id, p]));

  const filtered =
    statusFilter && statusFilter !== "all"
      ? all.filter((r) => r.status === statusFilter)
      : all;

  return filtered.map((r) => ({
    ...r,
    productName: prodMap.get(r.productId)?.name ?? "Product",
    productSlug: prodMap.get(r.productId)?.slug ?? "",
  }));
}

export function submitProductReview(input: {
  productId: string;
  userId?: string | null;
  authorName: string;
  authorEmail: string;
  rating: number;
  title?: string | null;
  body: string;
}) {
  if (!isFeatureEnabled("reviews_enabled", true)) {
    throw new ReviewError("Product reviews are currently disabled.", 403);
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new ReviewError("Rating must be between 1 and 5 stars.");
  }

  const db = getDb();
  const product = db.select().from(products).where(eq(products.id, input.productId)).get();
  if (!product || product.status !== "published") {
    throw new ReviewError("Product not found.", 404);
  }

  const normalizedEmail = input.authorEmail.trim().toLowerCase();

  // Verify whether this email or user has ordered this product (excluding cancelled/failed)
  const matchingOrders = db
    .select({ id: orders.id, status: orders.status })
    .from(orders)
    .where(eq(orders.customerEmail, normalizedEmail))
    .all()
    .filter((o) => o.status !== "cancelled" && o.status !== "failed");

  let verifiedPurchase = false;
  for (const ord of matchingOrders) {
    const line = db
      .select({ id: orderItems.id })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, ord.id), eq(orderItems.productId, product.id)))
      .get();
    if (line) {
      verifiedPurchase = true;
      break;
    }
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.insert(reviews)
    .values({
      id,
      productId: product.id,
      userId: input.userId ?? null,
      authorName: input.authorName.trim(),
      authorEmail: normalizedEmail,
      rating: input.rating,
      title: input.title?.trim() || null,
      body: input.body.trim(),
      verifiedPurchase,
      status: "pending",
      adminReply: null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return db.select().from(reviews).where(eq(reviews.id, id)).get()!;
}

export function moderateReview(
  reviewId: string,
  patch: { status?: "pending" | "approved" | "rejected"; adminReply?: string | null },
) {
  const db = getDb();
  const existing = db.select().from(reviews).where(eq(reviews.id, reviewId)).get();
  if (!existing) throw new ReviewError("Review not found.", 404);
  const now = new Date().toISOString();
  db.update(reviews)
    .set({
      status: patch.status ?? existing.status,
      adminReply:
        patch.adminReply !== undefined ? patch.adminReply?.trim() || null : existing.adminReply,
      updatedAt: now,
    })
    .where(eq(reviews.id, reviewId))
    .run();
  return db.select().from(reviews).where(eq(reviews.id, reviewId)).get()!;
}

// --- Customer Wishlists ---

export function listUserWishlistProductIds(userId: string): string[] {
  const db = getDb();
  return db
    .select({ productId: wishlists.productId })
    .from(wishlists)
    .where(eq(wishlists.userId, userId))
    .orderBy(desc(wishlists.createdAt))
    .all()
    .map((r) => r.productId);
}

export function addToWishlist(userId: string, productId: string) {
  if (!isFeatureEnabled("wishlist_enabled", true)) {
    throw new ReviewError("Wishlist is currently disabled.", 403);
  }
  const db = getDb();
  const existing = db
    .select()
    .from(wishlists)
    .where(and(eq(wishlists.userId, userId), eq(wishlists.productId, productId)))
    .get();
  if (existing) return existing;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.insert(wishlists)
    .values({ id, userId, productId, createdAt: now })
    .run();
  return { id, userId, productId, createdAt: now };
}

export function removeFromWishlist(userId: string, productId: string) {
  const db = getDb();
  db.delete(wishlists)
    .where(and(eq(wishlists.userId, userId), eq(wishlists.productId, productId)))
    .run();
}

export function recordReviewAuditSafe(orderId: string, note: string) {
  const sqlite = getSqlite();
  const db = getDb();
  sqlite.transaction(() => {
    db.insert(orderEvents)
      .values({
        id: crypto.randomUUID(),
        orderId,
        type: "review",
        message: note,
        visibleToCustomer: false,
        actorUserId: null,
        createdAt: new Date().toISOString(),
      })
      .run();
  }).immediate();
}
