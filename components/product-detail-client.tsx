"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  ShoppingBag,
  Star,
  Truck,
  X,
  ZoomIn,
} from "lucide-react";
import { useStore } from "@/components/store-shell";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import type {
  StorefrontContactInfo,
  StorefrontDeliverySummary,
} from "@/lib/storefront/shell-data";

const BLOCKED_LOOKBOOK_URLS = new Set([
  "/lookbook/bredrin-hoodie-side.jpeg",
  "/lookbook/adrenaline-duo-hanger.jpeg",
  "/lookbook/chocolate-hoodie-side.jpeg",
]);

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

export interface ColorSiblingLink {
  id: string;
  slug: string;
  name: string;
  colorHex: string;
  colorName: string;
}

export function ProductDetailClient({
  product,
  colorSiblings = [],
  relatedProducts = [],
  initialReviews = { reviews: [], count: 0, averageRating: 0 },
  reviewsEnabled = true,
  wishlistEnabled = true,
  initialSizeParam,
  deliverySummary,
  contact,
}: {
  product: HydratedProduct;
  colorSiblings?: ColorSiblingLink[];
  relatedProducts?: HydratedProduct[];
  initialReviews?: { reviews: ReviewItem[]; count: number; averageRating: number };
  reviewsEnabled?: boolean;
  wishlistEnabled?: boolean;
  initialSizeParam?: string | null;
  deliverySummary?: StorefrontDeliverySummary;
  contact?: StorefrontContactInfo;
}) {
  const router = useRouter();
  const { addToCart, openBag, auth } = useStore();

  const mediaList = React.useMemo(() => {
    const items: { src: string; alt: string; label: string }[] = [];
    if (product.frontImage)
      items.push({ src: product.frontImage, alt: `${product.name} front`, label: "Front" });
    // Mix first clean model photo early for Layout 4 #2
    const cleanGallery = product.gallery.filter((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src));
    if (cleanGallery[0]) {
      items.push({
        src: cleanGallery[0].src,
        alt: cleanGallery[0].alt,
        label: cleanGallery[0].label || "Model fit",
      });
    }
    if (product.backImage)
      items.push({ src: product.backImage, alt: `${product.name} back`, label: "Back" });
    if (product.sideImage)
      items.push({ src: product.sideImage, alt: `${product.name} side`, label: "Side" });
    for (const g of cleanGallery.slice(1)) {
      items.push({ src: g.src, alt: g.alt, label: g.label || "Lookbook" });
    }
    return items;
  }, [product]);

  const [activeMediaIdx, setActiveMediaIdx] = React.useState(0);
  const [zoomOpen, setZoomOpen] = React.useState(false);

  // Decision D7: Sizes start UNSELECTED unless `?size=M` was passed in the URL!
  const matchedSizeParam = React.useMemo(() => {
    if (!initialSizeParam?.trim()) return "";
    const target = initialSizeParam.trim().toUpperCase();
    const match = product.variants.find((v) => v.size.toUpperCase() === target && v.inStock);
    return match?.id ?? "";
  }, [initialSizeParam, product.variants]);

  const [selectedVariantId, setSelectedVariantId] = React.useState<string>(matchedSizeParam);
  const [quantity, setQuantity] = React.useState(1);
  const [sizePromptPulse, setSizePromptPulse] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [buyingNow, setBuyingNow] = React.useState(false);
  const [added, setAdded] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Back-in-stock alert state (for sold-out sizes or sold-out product)
  const [alertVariantId, setAlertVariantId] = React.useState<string>("");
  const [alertContact, setAlertContact] = React.useState("");
  const [alertConsent, setAlertConsent] = React.useState(false);
  const [alertBusy, setAlertBusy] = React.useState(false);
  const [alertMsg, setAlertMsg] = React.useState<string | null>(null);
  const [alertErr, setAlertErr] = React.useState<string | null>(null);

  // Sticky mobile bar visibility via IntersectionObserver on main CTA
  const mainCtaRef = React.useRef<HTMLDivElement | null>(null);
  const sizeSectionRef = React.useRef<HTMLDivElement | null>(null);
  const [showStickyBar, setShowStickyBar] = React.useState(false);

  // Wishlist & recently viewed
  const [wishlisted, setWishlisted] = React.useState(false);
  const [wishlistNotice, setWishlistNotice] = React.useState<string | null>(null);
  const [recentlyViewed, setRecentlyViewed] = React.useState<
    { slug: string; name: string; priceFormatted: string }[]
  >([]);

  // Review submission state
  const [reviewName, setReviewName] = React.useState("");
  const [reviewEmail, setReviewEmail] = React.useState("");
  const [reviewRating, setReviewRating] = React.useState(5);
  const [reviewTitle, setReviewTitle] = React.useState("");
  const [reviewBody, setReviewBody] = React.useState("");
  const [reviewBusy, setReviewBusy] = React.useState(false);
  const [reviewNotice, setReviewNotice] = React.useState<string | null>(null);

  // Touch swipe on gallery
  const touchStartX = React.useRef<number | null>(null);

  React.useEffect(() => {
    const node = mainCtaRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.bottom < 0);
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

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
        const raw = window.localStorage.getItem("drip4_recently_viewed_v2");
        const prev: { slug: string; name: string; priceFormatted: string }[] = raw
          ? JSON.parse(raw)
          : [];
        const others = prev.filter((item) => item && item.slug && item.slug !== product.slug);
        setRecentlyViewed(others.slice(0, 4));
        const nextEntry = {
          slug: product.slug,
          name: product.name,
          priceFormatted: product.priceFormatted,
        };
        window.localStorage.setItem(
          "drip4_recently_viewed_v2",
          JSON.stringify([nextEntry, ...others].slice(0, 8)),
        );
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, [product.slug, product.name, product.priceFormatted]);

  const selected = product.variants.find((v) => v.id === selectedVariantId) ?? null;
  const activeMedia = mediaList[activeMediaIdx] ?? mediaList[0];
  const allSoldOut = product.totalStock === 0;
  const soldOutVariants = product.variants.filter((v) => !v.inStock);
  const displayPriceMinor = selected ? selected.priceMinor : product.effectivePriceMinor;

  const promptChooseSize = () => {
    setError("Choose a size first.");
    setSizePromptPulse(true);
    sizeSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setSizePromptPulse(false), 900);
  };

  const handleAdd = async () => {
    if (allSoldOut) return;
    if (!selected || !selected.inStock) {
      promptChooseSize();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addToCart(selected.id, quantity);
      setAdded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to bag.");
    } finally {
      setBusy(false);
    }
  };

  const handleBuyNow = async () => {
    if (allSoldOut) return;
    if (!selected || !selected.inStock) {
      promptChooseSize();
      return;
    }
    setBuyingNow(true);
    setError(null);
    try {
      await addToCart(selected.id, quantity);
      router.push("/checkout");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not proceed to checkout.");
    } finally {
      setBuyingNow(false);
    }
  };

  const handleStockAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetVar = alertVariantId || soldOutVariants[0]?.id;
    if (!targetVar) return;
    setAlertBusy(true);
    setAlertErr(null);
    setAlertMsg(null);
    try {
      const res = await fetch(`/api/products/${product.slug}/stock-alert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: targetVar,
          contact: alertContact,
          consent: alertConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAlertErr(data.error || "Could not save alert.");
        return;
      }
      setAlertMsg(data.message || "We will let you know when it is back.");
      setAlertContact("");
    } finally {
      setAlertBusy(false);
    }
  };

  const handleToggleWishlist = async () => {
    setWishlistNotice(null);
    if (!auth.user) {
      setWishlistNotice("Sign in on the Account page to save items.");
      return;
    }
    const res = await fetch("/api/account/wishlist", {
      method: wishlisted ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id }),
    });
    if (res.ok) setWishlisted(!wishlisted);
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
      setReviewNotice(data.message || "Thank you! Your review will appear once approved.");
    } finally {
      setReviewBusy(false);
    }
  };

  const hasFabricDetails = Boolean(
    product.fabric || product.gsm || product.care || product.madeIn,
  );
  const whatsappUrl = contact?.whatsapp
    ? `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
        `Hi DRIP 4, I have a question about ${product.name} (${typeof window !== "undefined" ? window.location.href : `/products/${product.slug}`})`,
      )}`
    : null;

  const productFaqs =
    product.faq.length > 0
      ? product.faq
      : [
          {
            question: "Can I pay Cash on Delivery?",
            answer:
              deliverySummary?.codEnabled !== false
                ? "Yes — Cash on Delivery is available across all 64 districts in Bangladesh."
                : "See available payment methods at checkout.",
          },
          {
            question: "What if the size does not fit?",
            answer: `You can request a size exchange within ${deliverySummary?.returnWindowDays ?? 7} days of delivery directly from your order link.`,
          },
        ];

  return (
    <div className="mx-auto max-w-[1280px] overflow-x-clip px-4 pb-24 pt-5 sm:px-6 lg:px-10 lg:py-10">
      {/* 1. Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={`/shop/${product.categorySlug}`} className="hover:text-foreground">
              {product.categoryLabel}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="truncate font-medium text-foreground">{product.name}</li>
        </ol>
      </nav>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:mt-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start lg:gap-10">
        {/* 2. Photos (compact on mobile so price, sizes & CTA stay immediately reachable) */}
        <div className="min-w-0 flex flex-col gap-2.5">
          <div
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null || mediaList.length <= 1) return;
              const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(dx) > 40) {
                setActiveMediaIdx((prev) =>
                  dx < 0
                    ? (prev + 1) % mediaList.length
                    : (prev - 1 + mediaList.length) % mediaList.length,
                );
              }
            }}
            className="relative flex h-[38svh] max-h-[320px] w-full items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-muted/35 p-3 sm:h-[480px] sm:max-h-[520px] lg:aspect-[4/5] lg:h-auto lg:max-h-[680px] lg:p-6"
          >
            {activeMedia && (
              <img
                src={activeMedia.src}
                alt={activeMedia.alt}
                className="h-full w-auto max-w-full object-contain"
              />
            )}
            {activeMedia && (
              <span className="absolute bottom-3 left-3 rounded-full bg-background/85 px-3 py-1 text-[11px] font-medium text-foreground backdrop-blur-md">
                {activeMedia.label}
              </span>
            )}
            {activeMedia && (
              <button
                type="button"
                aria-label="Zoom product photo"
                onClick={() => setZoomOpen(true)}
                className="absolute bottom-3 right-3 inline-flex size-9 items-center justify-center rounded-full bg-background/85 text-foreground backdrop-blur-md hover:bg-background"
              >
                <ZoomIn className="size-4" />
              </button>
            )}
            {mediaList.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() =>
                    setActiveMediaIdx((prev) => (prev - 1 + mediaList.length) % mediaList.length)
                  }
                  className="absolute left-2.5 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 text-foreground backdrop-blur-sm hover:bg-background"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => setActiveMediaIdx((prev) => (prev + 1) % mediaList.length)}
                  className="absolute right-2.5 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 text-foreground backdrop-blur-sm hover:bg-background"
                >
                  <ChevronRight className="size-4" />
                </button>
              </>
            )}
          </div>

          {mediaList.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {mediaList.map((m, idx) => (
                <button
                  key={`${m.src}-${idx}`}
                  type="button"
                  aria-label={`View ${m.label}`}
                  onClick={() => setActiveMediaIdx(idx)}
                  className={`h-16 w-14 shrink-0 overflow-hidden rounded-xl border bg-muted/40 p-1 outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring sm:h-20 sm:w-16 ${
                    idx === activeMediaIdx
                      ? "border-foreground ring-2 ring-foreground ring-offset-1 ring-offset-background"
                      : "border-border hover:border-foreground/50"
                  }`}
                >
                  <img src={m.src} alt={m.alt} className="size-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3–10. Info, Colour, Sizes, Quantity, CTAs, Delivery Box, WhatsApp & Accordions */}
        <div className="min-w-0 flex flex-col gap-4 lg:sticky lg:top-24 lg:gap-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
                {product.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {formatMoneyMinor(displayPriceMinor)}
                </span>
                {product.isOnSale && product.compareAtPriceMinor !== null && (
                  <span className="text-sm tabular-nums text-muted-foreground line-through">
                    {formatMoneyMinor(product.compareAtPriceMinor)}
                  </span>
                )}
                {initialReviews.count > 0 && (
                  <a
                    href="#reviews"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Star className="size-3.5 fill-foreground text-foreground" />
                    {initialReviews.averageRating.toFixed(1)} ({initialReviews.count})
                  </a>
                )}
              </div>
            </div>

            {wishlistEnabled && (
              <button
                type="button"
                onClick={handleToggleWishlist}
                aria-label={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted"
              >
                <Heart
                  className={`size-4 ${wishlisted ? "fill-foreground text-foreground" : "text-muted-foreground"}`}
                />
              </button>
            )}
          </div>

          {wishlistNotice && <p className="text-xs text-muted-foreground">{wishlistNotice}</p>}

          {/* 4. Colour Siblings (links to matching products in same styleGroup) */}
          {colorSiblings.length > 1 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Colour:{" "}
                <span className="text-foreground">
                  {colorSiblings.find((c) => c.slug === product.slug)?.colorName ||
                    product.variants[0]?.color}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {colorSiblings.map((sib) => {
                  const isCurrent = sib.slug === product.slug;
                  return (
                    <Link
                      key={sib.id}
                      href={`/products/${sib.slug}`}
                      aria-current={isCurrent ? "page" : undefined}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        isCurrent
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-foreground hover:border-foreground/50"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="size-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: sib.colorHex }}
                      />
                      <span>{sib.colorName}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Sizes (Unselected by default — D7! No SKU or raw stock counts!) */}
          <div
            ref={sizeSectionRef}
            className={`space-y-2.5 rounded-2xl transition-colors ${
              sizePromptPulse ? "ring-2 ring-foreground ring-offset-4 ring-offset-background" : ""
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">Size</span>
                {selected ? (
                  <span className="text-muted-foreground">
                    {!selected.inStock
                      ? "Sold out"
                      : selected.stockQuantity <= selected.lowStockThreshold
                        ? `Only ${selected.stockQuantity} left`
                        : "In stock"}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {allSoldOut ? "Sold out" : "Pick your size"}
                  </span>
                )}
              </div>
              <Link
                href="/size-guide"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:opacity-75"
              >
                <Ruler className="size-3.5" />
                Size guide
              </Link>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {product.variants.map((v) => {
                const isSel = selected?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={isSel}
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

            {error && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}
          </div>

          {/* 6. Quantity, Add to Bag & Buy Now */}
          {!allSoldOut ? (
            <div ref={mainCtaRef} className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div
                  aria-label="Quantity"
                  className="inline-flex h-12 items-center rounded-full border border-border px-1"
                >
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="min-w-7 text-center text-sm font-medium tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() =>
                      setQuantity((q) =>
                        selected ? Math.min(selected.stockQuantity || 10, q + 1) : Math.min(10, q + 1),
                      )
                    }
                    className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || buyingNow}
                  onClick={handleAdd}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background shadow-sm transition-opacity hover:opacity-92 disabled:opacity-45"
                >
                  {added ? (
                    <>
                      <Check className="size-4" />
                      <span>Added to Bag · Size {selected?.size}</span>
                    </>
                  ) : !selected ? (
                    <span>Choose a size</span>
                  ) : (
                    <>
                      <ShoppingBag className="size-4" strokeWidth={1.6} />
                      <span>{busy ? "Adding…" : "Add to Bag"}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={busy || buyingNow}
                  onClick={handleBuyNow}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-foreground px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-45"
                >
                  {buyingNow ? "Opening checkout…" : "Buy now"}
                </button>
                {added && (
                  <button
                    type="button"
                    onClick={openBag}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-foreground hover:bg-muted"
                  >
                    Open Bag
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div ref={mainCtaRef} className="rounded-xl border border-border bg-muted/30 p-4 text-sm">
              <p className="font-medium text-foreground">This piece is currently sold out.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Leave your phone number or email below to hear first if it comes back.
              </p>
            </div>
          )}

          {/* Back-in-stock alert (shown whenever any size is sold out) */}
          {soldOutVariants.length > 0 && (
            <form
              onSubmit={handleStockAlert}
              className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-4 text-xs"
            >
              <p className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Bell className="size-3.5" />
                Sold-out size? Tell me when it is back
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Sold out size"
                  value={alertVariantId || soldOutVariants[0]?.id}
                  onChange={(e) => setAlertVariantId(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                >
                  {soldOutVariants.map((v) => (
                    <option key={v.id} value={v.id}>
                      Size {v.size}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={alertContact}
                  onChange={(e) => setAlertContact(e.target.value)}
                  placeholder="017XXXXXXXX or email"
                  className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                />
                <button
                  type="submit"
                  disabled={alertBusy}
                  className="h-9 rounded-full bg-foreground px-4 text-xs font-medium text-background disabled:opacity-45"
                >
                  Notify me
                </button>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={alertConsent}
                  onChange={(e) => setAlertConsent(e.target.checked)}
                  className="accent-foreground"
                />
                Yes, send me a one-time message if this size restocks.
              </label>
              {alertErr && <p className="text-destructive">{alertErr}</p>}
              {alertMsg && <p className="font-medium text-foreground">{alertMsg}</p>}
            </form>
          )}

          {/* 7. Delivery Box (100% DB-driven) */}
          {deliverySummary && (
            <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-4 text-xs">
              <div className="flex items-start gap-2.5">
                <Truck className="mt-0.5 size-4 shrink-0 text-foreground" />
                <div className="space-y-1 text-muted-foreground">
                  {deliverySummary.dhakaRateMinor !== null && (
                    <p>
                      <strong className="text-foreground">Inside Dhaka:</strong>{" "}
                      {formatMoneyMinor(deliverySummary.dhakaRateMinor)} (
                      {deliverySummary.dhakaDays || "1-2 business days"})
                      {deliverySummary.dhakaFreeOverMinor
                        ? ` · Free over ${formatMoneyMinor(deliverySummary.dhakaFreeOverMinor)}`
                        : ""}
                    </p>
                  )}
                  {deliverySummary.outsideRateMinor !== null && (
                    <p>
                      <strong className="text-foreground">Outside Dhaka:</strong>{" "}
                      {formatMoneyMinor(deliverySummary.outsideRateMinor)} (
                      {deliverySummary.outsideDays || "3-5 business days"})
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2.5 border-t border-border/60 pt-2 text-muted-foreground">
                <RotateCcw className="size-3.5 shrink-0 text-foreground" />
                <span>
                  {deliverySummary.codEnabled ? "Cash on delivery · " : ""}
                  {deliverySummary.returnWindowDays}-day size exchange after delivery
                </span>
              </div>
            </div>
          )}

          {/* 8. Ask on WhatsApp (hidden unless WhatsApp number is configured) */}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border px-5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <MessageCircle className="size-4" />
              Ask about this piece on WhatsApp
            </a>
          )}

          {/* 9. Why buy it + Short Points */}
          {(product.description || product.details.length > 0) && (
            <div className="space-y-3 border-t border-border/70 pt-5">
              {product.description && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {product.description}
                </p>
              )}
              {product.details.length > 0 && (
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                  {product.details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* 10. Open-and-Close Accordions (hiding any missing fact section) */}
          <div className="divide-y divide-border/80 border-y border-border/80 text-sm">
            {hasFabricDetails && (
              <details className="group py-3.5">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-foreground">
                  <span>Fabric and care</span>
                  <span className="text-muted-foreground group-open:rotate-45">+</span>
                </summary>
                <ul className="mt-2.5 space-y-1 text-xs leading-relaxed text-muted-foreground">
                  {product.fabric && <li>Fabric: {product.fabric}</li>}
                  {product.gsm && <li>Weight: {product.gsm} GSM</li>}
                  {product.care && <li>Care: {product.care}</li>}
                  {product.madeIn && <li>Made in: {product.madeIn}</li>}
                </ul>
              </details>
            )}

            <details className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-foreground">
                <span>Size and fit</span>
                <span className="text-muted-foreground group-open:rotate-45">+</span>
              </summary>
              <div className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                {product.fitNote && <p>{product.fitNote}</p>}
                {product.modelNote && <p>{product.modelNote}</p>}
                <p>
                  Compare a piece you already own against our{" "}
                  <Link href="/size-guide" className="font-medium text-foreground underline">
                    Size Guide
                  </Link>
                  .
                </p>
              </div>
            </details>

            <details className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-foreground">
                <span>Delivery and returns</span>
                <span className="text-muted-foreground group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                We ship across all 64 districts in Bangladesh. Request a size exchange or return
                within {deliverySummary?.returnWindowDays ?? 7} days of delivery directly from your
                order link.{" "}
                <Link
                  href="/pages/shipping-returns"
                  className="font-medium text-foreground underline"
                >
                  Full policy
                </Link>
                .
              </p>
            </details>

            <details className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-foreground">
                <span>Questions</span>
                <span className="text-muted-foreground group-open:rotate-45">+</span>
              </summary>
              <dl className="mt-2.5 space-y-2 text-xs">
                {productFaqs.map((f) => (
                  <div key={f.question}>
                    <dt className="font-medium text-foreground">{f.question}</dt>
                    <dd className="mt-0.5 text-muted-foreground">{f.answer}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </div>
      </div>

      {/* 11. Reviews */}
      {reviewsEnabled && (
        <section id="reviews" className="mt-16 border-t border-border/70 pt-10">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-medium tracking-tight">Customer Reviews</h2>
                <span className="text-xs text-muted-foreground">
                  {initialReviews.count > 0
                    ? `${initialReviews.averageRating.toFixed(1)} / 5 from ${initialReviews.count} ${initialReviews.count === 1 ? "review" : "reviews"}`
                    : "No reviews yet"}
                </span>
              </div>

              {initialReviews.reviews.length === 0 ? (
                <p className="rounded-2xl border border-border/70 p-6 text-sm text-muted-foreground">
                  Be the first to share how {product.name} fits and feels.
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
              <h3 className="text-base font-medium">Write a review</h3>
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
                placeholder="How does it fit? What did you like?"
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

      {/* 12. Goes well with (3–4 in-stock products) */}
      {relatedProducts.length > 0 && (
        <section className="mt-16 border-t border-border/70 pt-10">
          <h2 className="text-lg font-medium tracking-tight">Goes well with</h2>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
            {relatedProducts.map((p) => (
              <Link
                key={p.id}
                href={`/products/${p.slug}`}
                className="group flex flex-col rounded-2xl border border-border/70 p-3 transition-colors hover:border-foreground/40 sm:p-4"
              >
                <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-muted/40 p-3">
                  {p.frontImage && (
                    <img
                      src={p.frontImage}
                      alt={p.name}
                      className="h-full w-auto object-contain transition-transform group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {p.priceFormatted}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="mt-12 border-t border-border/70 pt-8">
          <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Recently viewed
          </h2>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {recentlyViewed.map((p) => (
              <Link
                key={p.slug}
                href={`/products/${p.slug}`}
                className="inline-flex items-center gap-2 rounded-full border border-border px-3.5 py-1.5 text-xs hover:bg-muted"
              >
                <span className="font-medium text-foreground">{p.name}</span>
                <span className="tabular-nums text-muted-foreground">{p.priceFormatted}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 13. Sticky Mobile Bottom Bar (shown only when main CTA is off screen) */}
      {showStickyBar && !allSoldOut && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-lg lg:hidden">
          <div>
            <p className="text-xs text-muted-foreground">
              {selected ? `Size ${selected.size}` : product.name}
            </p>
            <p className="text-base font-semibold tabular-nums text-foreground">
              {formatMoneyMinor(displayPriceMinor)}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleAdd}
            className="h-11 rounded-full bg-foreground px-6 text-sm font-medium text-background"
          >
            {!selected ? "Choose a size" : added ? "Added to Bag" : "Add to Bag"}
          </button>
        </div>
      )}

      {/* Zoom Lightbox */}
      {zoomOpen && activeMedia && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed photo"
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            aria-label="Close zoom"
            onClick={() => setZoomOpen(false)}
            className="absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-full bg-background text-foreground"
          >
            <X className="size-4" />
          </button>
          <img
            src={activeMedia.src}
            alt={activeMedia.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88svh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
