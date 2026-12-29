"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from "lucide-react";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { StorefrontDeliverySummary } from "@/lib/storefront/shell-data";

const BLOCKED_LOOKBOOK_URLS = new Set([
  "/lookbook/bredrin-hoodie-side.jpeg",
  "/lookbook/adrenaline-duo-hanger.jpeg",
  "/lookbook/chocolate-hoodie-side.jpeg",
]);

function primaryPhotoFor(product: HydratedProduct): string {
  const cleanModel = product.gallery.find((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src));
  return cleanModel?.src || product.frontImage || "/lookbook/chocolate-hoodie-back.jpeg";
}

function defaultVariantFor(product: HydratedProduct) {
  return (
    product.variants.find((v) => v.size === "L" && v.inStock) ??
    product.variants.find((v) => v.inStock) ??
    product.variants[0] ??
    null
  );
}

export function ClosingConversionBand({
  products,
  deliverySummary,
}: {
  products: HydratedProduct[];
  deliverySummary: StorefrontDeliverySummary;
}) {
  const router = useRouter();
  const stageRef = React.useRef<HTMLDivElement>(null);

  const [selectedProductId, setSelectedProductId] = React.useState<string>(
    products[0]?.id ?? "",
  );
  const selectedProduct =
    products.find((p) => p.id === selectedProductId) ?? products[0] ?? null;

  const [selectedVariantId, setSelectedVariantId] = React.useState<string>(() =>
    selectedProduct ? defaultVariantFor(selectedProduct)?.id ?? "" : "",
  );
  const [viewMode, setViewMode] = React.useState<"editorial" | "studio">("editorial");
  const [cart, setCart] = React.useState<HydratedCart | null>(null);
  const [busyMode, setBusyMode] = React.useState<"bag" | "checkout" | null>(null);
  const [addedBadge, setAddedBadge] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Sync live cart on mount and whenever SiteHeader or Rail Detail modifies the bag
  React.useEffect(() => {
    let active = true;
    fetch("/api/cart", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.cart) setCart(data.cart);
      })
      .catch(() => {});

    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ cart?: HydratedCart }>).detail;
      if (detail?.cart) setCart(detail.cart);
    };
    window.addEventListener("drip4:cart-updated", onSync);
    return () => {
      active = false;
      window.removeEventListener("drip4:cart-updated", onSync);
    };
  }, []);

  if (!selectedProduct) return null;

  const activeVariant =
    selectedProduct.variants.find((v) => v.id === selectedVariantId) ??
    defaultVariantFor(selectedProduct);

  const editorialSrc = primaryPhotoFor(selectedProduct);
  const studioSrc = selectedProduct.frontImage || editorialSrc;
  const activePhotoSrc = viewMode === "studio" ? studioSrc : editorialSrc;
  const isStudioCutout = viewMode === "studio" && Boolean(selectedProduct.frontImage);

  const selectProduct = (product: HydratedProduct) => {
    setSelectedProductId(product.id);
    setSelectedVariantId(defaultVariantFor(product)?.id ?? "");
    setViewMode("editorial");
    setErrorMsg(null);
    setAddedBadge(null);
  };

  const addVariantToCart = async (variantId: string) => {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, delta: 1 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not add item to bag.");
    if (data.cart) {
      setCart(data.cart);
      window.dispatchEvent(new CustomEvent("drip4:cart-updated", { detail: { cart: data.cart } }));
    }
    return data.cart as HydratedCart | undefined;
  };

  const handleInstantCheckout = async () => {
    if (!activeVariant || !activeVariant.inStock || busyMode) return;
    setBusyMode("checkout");
    setErrorMsg(null);
    try {
      await addVariantToCart(activeVariant.id);
      router.push("/checkout");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not start checkout.");
      setBusyMode(null);
    }
  };

  const handleAddToBag = async () => {
    if (!activeVariant || !activeVariant.inStock || busyMode) return;
    setBusyMode("bag");
    setErrorMsg(null);
    try {
      await addVariantToCart(activeVariant.id);
      setAddedBadge(`Added ${selectedProduct.name} · Size ${activeVariant.size}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add item to bag.");
    } finally {
      setBusyMode(null);
    }
  };

  // Pointer-reactive soft spotlight over the obsidian stage (zero React re-renders)
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--cv-mx", `${(e.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty("--cv-my", `${(e.clientY - rect.top).toFixed(1)}px`);
    el.style.setProperty("--cv-mg", "1");
  };

  const handlePointerLeave = () => {
    stageRef.current?.style.setProperty("--cv-mg", "0");
  };

  // Real free-delivery AOV progress computation (strictly from live DB settings + live cart)
  const freeThreshold = deliverySummary.dhakaFreeOverMinor;
  const bagSubtotal = cart?.subtotalMinor ?? 0;
  const bagCount = cart?.itemCount ?? 0;
  const projectedSubtotal = bagCount > 0 ? bagSubtotal : (activeVariant?.priceMinor ?? 0);
  const freeRemaining =
    freeThreshold && freeThreshold > 0 ? Math.max(0, freeThreshold - projectedSubtotal) : null;
  const freeProgressPct =
    freeThreshold && freeThreshold > 0
      ? Math.min(100, Math.round((projectedSubtotal / freeThreshold) * 100))
      : 0;
  const freeUnlocked = Boolean(freeThreshold && bagCount > 0 && bagSubtotal >= freeThreshold);

  const tickerItems = [
    deliverySummary.codEnabled
      ? "CASH ON DELIVERY · ALL 64 DISTRICTS"
      : "VERIFIED CHECKOUT · NATIONWIDE",
    "PAY ONLY WHEN YOUR PARCEL ARRIVES",
    `${deliverySummary.returnWindowDays}-DAY EASY SIZE EXCHANGE`,
    "INSPECTED & PACKED IN SYLHET",
    freeThreshold ? `FREE DHAKA DELIVERY OVER ${formatMoneyMinor(freeThreshold)}` : null,
    "NO ACCOUNT NEEDED TO ORDER",
  ].filter(Boolean) as string[];

  return (
    <section
      id="claim-drop"
      data-8b-section="claim-drop"
      aria-label="Quick order DRIP 4 pieces"
      className="cv-section"
    >
      {/* Kinetic Marquee Ticker */}
      <div className="cv-marquee" aria-hidden="true">
        <div className="cv-marquee__track">
          {[0, 1].map((dup) => (
            <div key={dup} className="cv-marquee__group">
              {tickerItems.map((text, idx) => (
                <span key={`${dup}-${idx}`} className="cv-marquee__item">
                  <span className="cv-marquee__dot" />
                  <span>{text}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Main Obsidian Interactive Conversion Card */}
      <div className="cv-wrap">
        <div
          ref={stageRef}
          className="cv-stage"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <div className="cv-stage__glow" aria-hidden="true" />
          <div className="cv-stage__grid-lines" aria-hidden="true" />

          <div className="cv-stage__inner">
            {/* LEFT: Live Animated Garment Showcase + 6-Piece Quick Switcher */}
            <div className="cv-visual" data-8b-motion="rise">
              <div className="cv-visual__frame">
                <img
                  key={`${selectedProduct.id}-${viewMode}`}
                  src={activePhotoSrc}
                  alt={selectedProduct.name}
                  className={`cv-visual__img ${isStudioCutout ? "cv-visual__img--cutout" : ""}`}
                />

                {/* Top live availability pill */}
                <div className="cv-visual__top">
                  <span className="cv-live-pill">
                    <span className="cv-pulse" aria-hidden="true" />
                    <span>
                      {activeVariant?.inStock
                        ? activeVariant.stockQuantity <= activeVariant.lowStockThreshold
                          ? `Only ${activeVariant.stockQuantity} left in ${activeVariant.size}`
                          : "In stock · Ready in Sylhet"
                        : "Sold out in this size"}
                    </span>
                  </span>

                  {selectedProduct.frontImage && (
                    <div className="cv-view-toggle" role="group" aria-label="Garment photo view">
                      <button
                        type="button"
                        onClick={() => setViewMode("editorial")}
                        aria-pressed={viewMode === "editorial"}
                        className={viewMode === "editorial" ? "is-active" : ""}
                      >
                        On model
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("studio")}
                        aria-pressed={viewMode === "studio"}
                        className={viewMode === "studio" ? "is-active" : ""}
                      >
                        Cutout
                      </button>
                    </div>
                  )}
                </div>

                {/* Bottom quick link overlay */}
                <div className="cv-visual__bottom">
                  <span className="cv-visual__cat">{selectedProduct.categoryLabel}</span>
                  <Link
                    href={`/products/${selectedProduct.slug}`}
                    className="cv-visual__inspect"
                  >
                    <span>Full details</span>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </div>

              {/* 6-Piece Tactile Selector Strip */}
              <div className="cv-switcher" role="tablist" aria-label="Choose a DRIP 4 garment">
                {products.map((item) => {
                  const isCurrent = item.id === selectedProduct.id;
                  const thumb = primaryPhotoFor(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => selectProduct(item)}
                      className={`cv-thumb ${isCurrent ? "is-selected" : ""}`}
                    >
                      <img src={thumb} alt={item.name} loading="lazy" />
                      <span className="cv-thumb__price tabular-nums">{item.priceFormatted}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: High-Conversion Claim & Instant COD Checkout Column */}
            <div className="cv-panel">
              <div className="cv-panel__head">
                <p className="cv-kicker">
                  <Sparkles className="size-3.5" />
                  <span>Direct from Sylhet · Zero upfront risk</span>
                </p>
                <h2
                  className="ed-display cv-title"
                  data-8b-motion="slab"
                  data-8b-items=":scope > .ln"
                >
                  <span className="ln">Lock your size.</span>
                  <span className="ln">Pay at your door.</span>
                </h2>
              </div>

              {/* Selected Product Summary + Price */}
              <div className="cv-selected" key={selectedProduct.id}>
                <div className="cv-selected__row">
                  <div>
                    <h3 className="cv-selected__name">{selectedProduct.name}</h3>
                    {selectedProduct.description && (
                      <p className="cv-selected__desc">{selectedProduct.description}</p>
                    )}
                  </div>
                  <div className="cv-selected__price-box">
                    <span className="cv-selected__price tabular-nums">
                      {activeVariant
                        ? formatMoneyMinor(activeVariant.priceMinor)
                        : selectedProduct.priceFormatted}
                    </span>
                    {selectedProduct.isOnSale && selectedProduct.compareAtPriceMinor && (
                      <span className="cv-selected__compare tabular-nums">
                        {formatMoneyMinor(selectedProduct.compareAtPriceMinor)}
                      </span>
                    )}
                  </div>
                </div>

                {selectedProduct.details.length > 0 && (
                  <ul className="cv-specs">
                    {selectedProduct.details.slice(0, 3).map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Size Picker */}
              <div className="cv-sizes">
                <div className="cv-sizes__header">
                  <span className="cv-sizes__label">Choose size</span>
                  <Link href="/size-guide" className="cv-sizes__guide">
                    Size guide ↗
                  </Link>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Select garment size"
                  className="cv-sizes__grid"
                >
                  {selectedProduct.variants.map((variant) => {
                    const isPicked = activeVariant?.id === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        role="radio"
                        aria-checked={isPicked}
                        disabled={!variant.inStock}
                        onClick={() => {
                          setSelectedVariantId(variant.id);
                          setErrorMsg(null);
                          setAddedBadge(null);
                        }}
                        className={`cv-size-btn ${isPicked ? "is-picked" : ""}`}
                      >
                        <span>{variant.size}</span>
                        {!variant.inStock && <span className="cv-size-btn__sub">Out</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Free-Delivery AOV Progress Bar (only rendered when DB configures a threshold) */}
              {freeThreshold && freeThreshold > 0 && (
                <div className="cv-aov">
                  <div className="cv-aov__row">
                    <span>
                      {freeUnlocked ? (
                        <strong className="text-[var(--ed-accent)]">
                          Free Dhaka delivery unlocked in your bag
                        </strong>
                      ) : bagCount > 0 && freeRemaining !== null && freeRemaining > 0 ? (
                        <>
                          Bag: <strong>{bagCount}</strong> ({formatMoneyMinor(bagSubtotal)}) · Add{" "}
                          <strong className="text-[var(--ed-accent)]">
                            {formatMoneyMinor(freeRemaining)}
                          </strong>{" "}
                          for free Dhaka delivery
                        </>
                      ) : freeRemaining !== null && freeRemaining > 0 ? (
                        <>
                          Free Dhaka delivery over{" "}
                          <strong>{formatMoneyMinor(freeThreshold)}</strong> — pair 2–3 pieces to
                          unlock
                        </>
                      ) : (
                        <strong className="text-[var(--ed-accent)]">
                          Qualifies for free Dhaka delivery
                        </strong>
                      )}
                    </span>
                    <span className="tabular-nums cv-aov__pct">{freeProgressPct}%</span>
                  </div>
                  <div className="cv-aov__bar" aria-hidden="true">
                    <span style={{ width: `${freeProgressPct}%` }} />
                  </div>
                </div>
              )}

              {errorMsg && <p className="cv-error">{errorMsg}</p>}

              {addedBadge && (
                <div className="cv-added">
                  <span className="inline-flex items-center gap-2">
                    <Check className="size-4 text-[var(--ed-accent)]" />
                    <span>{addedBadge}</span>
                  </span>
                  <Link href="/checkout" className="cv-added__link">
                    Go to checkout →
                  </Link>
                </div>
              )}

              {/* Primary & Secondary Conversion Actions */}
              <div className="cv-actions">
                <button
                  type="button"
                  disabled={!activeVariant?.inStock || busyMode !== null}
                  onClick={handleInstantCheckout}
                  className="cv-cta-primary"
                >
                  <span>
                    {busyMode === "checkout"
                      ? "Opening checkout…"
                      : deliverySummary.codEnabled
                        ? "Order now · Cash on Delivery"
                        : "Order now"}
                  </span>
                  <ArrowRight className="size-4 cv-cta-arrow" />
                </button>

                <button
                  type="button"
                  disabled={!activeVariant?.inStock || busyMode !== null}
                  onClick={handleAddToBag}
                  className="cv-cta-secondary"
                >
                  <ShoppingBag className="size-4" strokeWidth={1.7} />
                  <span>{busyMode === "bag" ? "Adding…" : "Add to bag"}</span>
                </button>
              </div>

              {/* Real Confidence Strip */}
              <div className="cv-trust">
                <span>
                  <ShieldCheck className="size-3.5" />
                  <span>
                    {deliverySummary.codEnabled
                      ? "৳0 upfront · Pay rider"
                      : "Verified checkout"}
                  </span>
                </span>
                {deliverySummary.dhakaRateMinor !== null && (
                  <span>
                    <Truck className="size-3.5" />
                    <span>
                      Dhaka {formatMoneyMinor(deliverySummary.dhakaRateMinor)}
                      {deliverySummary.outsideRateMinor !== null
                        ? ` · Outside ${formatMoneyMinor(deliverySummary.outsideRateMinor)}`
                        : ""}
                    </span>
                  </span>
                )}
                <span>
                  <RotateCcw className="size-3.5" />
                  <span>{deliverySummary.returnWindowDays}-day exchange</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
