"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Heart, ShoppingBag, Star } from "lucide-react";
import { useStore } from "@/components/store-shell";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";

interface ReviewItem {
  id: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase: boolean;
  adminReply: string | null;
  createdAt: string;
}

export function ProductDetailClient({
  product,
  relatedProducts = [],
  allProducts = [],
  initialReviews = { reviews: [], count: 0, averageRating: 0 },
  reviewsEnabled = true,
  wishlistEnabled = true,
}: {
  product: HydratedProduct;
  relatedProducts?: HydratedProduct[];
  allProducts?: HydratedProduct[];
  initialReviews?: { reviews: ReviewItem[]; count: number; averageRating: number };
  reviewsEnabled?: boolean;
  wishlistEnabled?: boolean;
}) {
  const { addToCart, openBag, auth } = useStore();
  const mediaList = React.useMemo(() => {
    const items: { src: string; alt: string; label: string }[] = [];
    if (product.frontImage)
      items.push({ src: product.frontImage, alt: `${product.name} front`, label: "Front" });
    if (product.backImage)
      items.push({ src: product.backImage, alt: `${product.name} back`, label: "Back" });
    if (product.sideImage)
      items.push({ src: product.sideImage, alt: `${product.name} side`, label: "Side" });
    for (const g of product.gallery) {
      items.push({ src: g.src, alt: g.alt, label: g.label || "Lookbook" });
    }
    return items;
  }, [product]);

  const [activeMediaIdx, setActiveMediaIdx] = React.useState(0);
  const defaultVariant =
    product.variants.find((v) => v.size === "L" && v.inStock) ??
    product.variants.find((v) => v.inStock) ??
    product.variants[0];
  const [selectedVariantId, setSelectedVariantId] = React.useState(defaultVariant?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  const [added, setAdded] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Wishlist state
  const [wishlisted, setWishlisted] = React.useState(false);
  const [wishlistNotice, setWishlistNotice] = React.useState<string | null>(null);

  // Recently viewed slugs
  const [recentSlugs, setRecentSlugs] = React.useState<string[]>([]);

  // Review submission state
  const [reviewName, setReviewName] = React.useState("");
  const [reviewEmail, setReviewEmail] = React.useState("");
  const [reviewRating, setReviewRating] = React.useState(5);
  const [reviewTitle, setReviewTitle] = React.useState("");
  const [reviewBody, setReviewBody] = React.useState("");
  const [reviewBusy, setReviewBusy] = React.useState(false);
  const [reviewNotice, setReviewNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!auth.user || !wishlistEnabled) return;
    let active = true;
    fetch("/api/account/wishlist", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.productIds)) {
          setWishlisted(data.productIds.includes(product.id));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.user, product.id, wishlistEnabled]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem("drip4_recently_viewed");
        const prev: string[] = raw ? JSON.parse(raw) : [];
        const others = prev.filter((s) => s !== product.slug);
        setRecentSlugs(others.slice(0, 4));
        window.localStorage.setItem(
          "drip4_recently_viewed",
          JSON.stringify([product.slug, ...others].slice(0, 8)),
        );
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, [product.slug]);

  const recentlyViewed = React.useMemo(
    () =>
      recentSlugs
        .map((s) => allProducts.find((p) => p.slug === s))
        .filter((p): p is HydratedProduct => Boolean(p)),
    [recentSlugs, allProducts],
  );

  const selected = product.variants.find((v) => v.id === selectedVariantId) ?? defaultVariant;
  const activeMedia = mediaList[activeMediaIdx] ?? mediaList[0];

  const handleAdd = async () => {
    if (!selected || !selected.inStock) return;
    setBusy(true);
    setError(null);
    try {
      await addToCart(selected.id, 1);
      setAdded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to bag.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleWishlist = async () => {
    setWishlistNotice(null);
    if (!auth.user) {
      setWishlistNotice("Sign in on the Account page to save items to your wishlist.");
      return;
    }
    const res = await fetch("/api/account/wishlist", {
      method: wishlisted ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id }),
    });
    if (res.ok) {
      setWishlisted(!wishlisted);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewBusy(true);
    setReviewNotice(null);
    try {
      const res = await fetch(`/api/products/${product.slug}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: auth.user?.fullName || reviewName,
          authorEmail: auth.user?.email || reviewEmail,
          rating: reviewRating,
          title: reviewTitle.trim() || undefined,
          body: reviewBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewNotice(data.error || "Could not submit review.");
        return;
      }
      setReviewTitle("");
      setReviewBody("");
      setReviewNotice(data.message || "Review submitted for moderation.");
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <Link
        href="/shop"
        className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Back to Catalog
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
        {/* Media Gallery */}
        <div className="flex flex-col gap-4">
          <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-muted/35 p-6">
            {activeMedia && (
              <img
                src={activeMedia.src}
                alt={activeMedia.alt}
                className="h-full w-auto max-w-full object-contain"
              />
            )}
            {activeMedia && (
              <span className="absolute bottom-4 left-4 rounded-full bg-background/85 px-3 py-1 text-xs font-medium text-foreground backdrop-blur-md">
                {activeMedia.label}
              </span>
            )}
          </div>

          {mediaList.length > 1 && (
            <div className="flex flex-wrap gap-2.5">
              {mediaList.map((m, idx) => (
                <button
                  key={`${m.src}-${idx}`}
                  type="button"
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`h-20 w-16 overflow-hidden rounded-xl border bg-muted/40 p-1 outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring ${
                    idx === activeMediaIdx
                      ? "border-foreground ring-2 ring-foreground ring-offset-2 ring-offset-background"
                      : "border-border hover:border-foreground/50"
                  }`}
                >
                  <img src={m.src} alt={m.alt} className="size-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info & Purchase */}
        <div className="flex flex-col gap-6 lg:sticky lg:top-24">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{product.categoryLabel}</p>
              <h1 className="mt-1.5 text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
                {product.name}
              </h1>
              <div className="mt-3 flex flex-wrap items-baseline gap-3">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {selected ? formatMoneyMinor(selected.priceMinor) : product.priceFormatted}
                </span>
                {product.salePriceMinor && product.salePriceMinor < product.basePriceMinor && (
                  <span className="text-sm tabular-nums text-muted-foreground line-through">
                    {formatMoneyMinor(product.basePriceMinor)}
                  </span>
                )}
                {initialReviews.count > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Star className="size-3.5 fill-foreground text-foreground" />
                    {initialReviews.averageRating.toFixed(1)} ({initialReviews.count})
                  </span>
                )}
              </div>
            </div>

            {wishlistEnabled && (
              <button
                type="button"
                onClick={handleToggleWishlist}
                aria-label={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted"
              >
                <Heart
                  className={`size-4 ${wishlisted ? "fill-foreground text-foreground" : "text-muted-foreground"}`}
                />
              </button>
            )}
          </div>

          {wishlistNotice && <p className="text-xs text-muted-foreground">{wishlistNotice}</p>}

          {product.description && (
            <p className="max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
              {product.description}
            </p>
          )}

          {product.details.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {product.details.map((d) => (
                <li
                  key={d}
                  className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"
                >
                  {d}
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-border/70 pt-6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Size
              </span>
              {selected && (
                <span className="tabular-nums text-muted-foreground">
                  SKU: {selected.sku} ·{" "}
                  {selected.inStock ? `${selected.stockQuantity} in stock` : "Out of stock"}
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2.5">
              {product.variants.map((v) => {
                const isSel = selected?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!v.inStock}
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setAdded(false);
                      setError(null);
                    }}
                    className={`h-11 rounded-full border text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 disabled:line-through ${
                      isSel
                        ? "border-foreground bg-foreground text-background"
                        : "border-border text-foreground hover:border-foreground/50 hover:bg-muted/50"
                    }`}
                  >
                    {v.size}
                  </button>
                );
              })}
            </div>

            {error && <p className="mt-3 text-xs text-destructive">{error}</p>}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={!selected || !selected.inStock || busy}
                onClick={handleAdd}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background shadow-sm transition-opacity hover:opacity-92 disabled:opacity-45"
              >
                {added ? (
                  <>
                    <Check className="size-4" />
                    <span>Added to Bag · Size {selected?.size}</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="size-4" strokeWidth={1.6} />
                    <span>{busy ? "Adding…" : "Add to Bag"}</span>
                  </>
                )}
              </button>

              {added && (
                <button
                  type="button"
                  onClick={openBag}
                  className="inline-flex h-12 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Open Bag
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Customer Reviews & Ratings */}
      {reviewsEnabled && (
        <section className="mt-16 border-t border-border/70 pt-10">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-medium tracking-tight">Customer Reviews</h2>
                <span className="text-xs text-muted-foreground">
                  {initialReviews.count > 0
                    ? `${initialReviews.averageRating.toFixed(1)} / 5 from ${initialReviews.count} ${initialReviews.count === 1 ? "review" : "reviews"}`
                    : "No published reviews yet"}
                </span>
              </div>

              {initialReviews.reviews.length === 0 ? (
                <p className="rounded-2xl border border-border/70 p-6 text-sm text-muted-foreground">
                  Be the first to share fit and fabric feedback on {product.name}.
                </p>
              ) : (
                <div className="space-y-3">
                  {initialReviews.reviews.map((rev) => (
                    <article key={rev.id} className="rounded-2xl border border-border p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{rev.authorName}</span>
                          {rev.verifiedPurchase && (
                            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium text-foreground">
                              Verified Buyer
                            </span>
                          )}
                        </div>
                        <span className="text-xs tracking-wider text-foreground">
                          {"★".repeat(rev.rating)}
                          {"☆".repeat(5 - rev.rating)}
                        </span>
                      </div>
                      {rev.title && <p className="mt-2 text-sm font-medium">{rev.title}</p>}
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                        {rev.body}
                      </p>
                      {rev.adminReply && (
                        <div className="mt-3 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">DRIP 4 reply: </span>
                          {rev.adminReply}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmitReview}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-6"
            >
              <h3 className="text-base font-medium">Write a Review</h3>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className={`text-lg transition-opacity ${
                      star <= reviewRating ? "text-foreground" : "text-muted-foreground/40"
                    }`}
                    aria-label={`${star} stars`}
                  >
                    ★
                  </button>
                ))}
                <span className="ml-2 text-xs text-muted-foreground">{reviewRating} / 5</span>
              </div>

              {!auth.user && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={reviewName}
                    onChange={(e) => setReviewName(e.target.value)}
                    placeholder="Your name"
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                  <input
                    required
                    type="email"
                    value={reviewEmail}
                    onChange={(e) => setReviewEmail(e.target.value)}
                    placeholder="Your email"
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              )}

              <input
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
                placeholder="Headline (optional)"
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
              />
              <textarea
                required
                rows={3}
                value={reviewBody}
                onChange={(e) => setReviewBody(e.target.value)}
                placeholder="Share sizing, fabric weight, and finish notes…"
                className="w-full rounded-xl border border-border bg-background p-3 text-xs"
              />

              {reviewNotice && <p className="text-xs text-foreground">{reviewNotice}</p>}

              <button
                type="submit"
                disabled={reviewBusy}
                className="h-10 rounded-full bg-foreground px-5 text-xs font-medium text-background disabled:opacity-50"
              >
                {reviewBusy ? "Submitting…" : "Submit review"}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Related Pieces */}
      {relatedProducts.length > 0 && (
        <section className="mt-16 border-t border-border/70 pt-10">
          <h2 className="text-lg font-medium tracking-tight">Related on the Rail</h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-3">
            {relatedProducts.map((p) => (
              <Link
                key={p.id}
                href={`/products/${p.slug}`}
                className="group flex flex-col rounded-2xl border border-border/70 p-4 transition-colors hover:border-foreground/40"
              >
                <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-muted/40 p-4">
                  {p.frontImage && (
                    <img
                      src={p.frontImage}
                      alt={p.name}
                      className="h-full w-auto object-contain transition-transform group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{p.name}</span>
                  <span className="tabular-nums text-muted-foreground">{p.priceFormatted}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="mt-12 border-t border-border/70 pt-8">
          <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Recently Viewed
          </h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {recentlyViewed.map((p) => (
              <Link
                key={p.id}
                href={`/products/${p.slug}`}
                className="inline-flex items-center gap-2.5 rounded-full border border-border px-3.5 py-1.5 text-xs hover:bg-muted"
              >
                <span className="font-medium text-foreground">{p.name}</span>
                <span className="tabular-nums text-muted-foreground">{p.priceFormatted}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
