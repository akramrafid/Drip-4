"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Check, ShoppingBag } from "lucide-react";
import ClothingRailHero, { type RailGarment } from "@/components/ui/product-rail-gallery";
import { SiteHeader, type HeaderAuthState, type HeaderCategory } from "@/components/site-header";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";

function DetailPurchaseControls({
  product,
  onAddToCart,
  onOpenBag,
}: {
  product: HydratedProduct;
  onAddToCart: (variantId: string) => Promise<boolean>;
  onOpenBag: () => void;
}) {
  const defaultVariant =
    product.variants.find((v) => v.size === "L" && v.inStock) ??
    product.variants.find((v) => v.inStock) ??
    product.variants[0];

  const [selectedVariantId, setSelectedVariantId] = React.useState<string>(
    defaultVariant?.id ?? "",
  );
  const [busy, setBusy] = React.useState(false);
  const [addedVariantId, setAddedVariantId] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const selected =
    product.variants.find((v) => v.id === selectedVariantId) ?? defaultVariant;
  const justAdded = Boolean(selected && addedVariantId === selected.id);

  const handleAdd = async () => {
    if (!selected || !selected.inStock) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const ok = await onAddToCart(selected.id);
      if (ok) setAddedVariantId(selected.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add item to bag.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Select size
        </span>
        {selected && (
          <span className="text-xs font-medium tabular-nums text-foreground">
            {formatMoneyMinor(selected.priceMinor)}
            {selected.inStock && selected.stockQuantity <= selected.lowStockThreshold && (
              <span className="ml-2 text-muted-foreground">
                · {selected.stockQuantity} left
              </span>
            )}
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Choose garment size"
        className="grid grid-cols-4 gap-2"
      >
        {product.variants.map((variant) => {
          const isSelected = selected?.id === variant.id;
          return (
            <button
              key={variant.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={!variant.inStock}
              onClick={() => {
                setSelectedVariantId(variant.id);
                setErrorMsg(null);
              }}
              className={`h-9 rounded-full border text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 disabled:line-through ${
                isSelected
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-foreground hover:border-foreground/50 hover:bg-muted/50"
              }`}
            >
              {variant.size}
            </button>
          );
        })}
      </div>

      {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={!selected || !selected.inStock || busy}
          onClick={handleAdd}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background shadow-sm outline-none transition-[transform,opacity] hover:opacity-92 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-45"
        >
          {justAdded ? (
            <>
              <Check className="size-4" strokeWidth={1.8} />
              <span>Added · Size {selected?.size}</span>
            </>
          ) : !selected?.inStock ? (
            <span>Out of stock</span>
          ) : (
            <>
              <ShoppingBag className="size-4" strokeWidth={1.6} />
              <span>{busy ? "Adding…" : "Add to Bag"}</span>
              <span className="tabular-nums opacity-75">
                · {formatMoneyMinor(selected.priceMinor)}
              </span>
            </>
          )}
        </button>

        {justAdded && (
          <button
            type="button"
            onClick={onOpenBag}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-border px-4 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            View bag
          </button>
        )}
      </div>

      <Link
        href={`/products/${product.slug}`}
        className="inline-flex items-center justify-center gap-1 pt-0.5 text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground md:justify-start"
      >
        <span>Open full product page</span>
        <ArrowUpRight className="size-3.5" />
      </Link>
    </div>
  );
}

export interface StorefrontClientProps {
  initialProducts: HydratedProduct[];
  categories: HeaderCategory[];
  settings: Record<string, string>;
  footerPages?: { id: string; slug: string; title: string }[];
  autoplay?: boolean;
}

export default function ClothingRailHeroDemo({
  initialProducts,
  categories,
  settings,
  footerPages = [],
  autoplay = true,
}: StorefrontClientProps) {
  const [products] = React.useState<HydratedProduct[]>(initialProducts);
  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [cart, setCart] = React.useState<HydratedCart | null>(null);
  const [bagOpen, setBagOpen] = React.useState(false);
  const [requestedItemId, setRequestedItemId] = React.useState<string | null>(null);
  const [auth, setAuth] = React.useState<HeaderAuthState>({ user: null, isStaff: false });

  React.useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/cart", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cartData, authData]) => {
        if (!active) return;
        if (cartData?.cart) setCart(cartData.cart);
        if (authData) setAuth({ user: authData.user, isStaff: Boolean(authData.isStaff) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const railProducts = React.useMemo(() => {
    const onRail = products.filter((p) => p.showOnRail);
    const list = onRail.length > 0 ? onRail : products;
    if (activeCategory === "all") return list;
    return list.filter((p) => p.categorySlug === activeCategory);
  }, [products, activeCategory]);

  const railGarments: RailGarment[] = React.useMemo(
    () =>
      railProducts.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? undefined,
        kind: p.garmentKind,
        color: p.colorHex,
        tag: p.priceFormatted,
        details: p.details,
        image: p.frontImage ?? undefined,
        backImage: p.backImage ?? undefined,
        sideImage: p.sideImage ?? undefined,
        gallery: p.gallery.map((g) => ({ src: g.src, alt: g.alt, label: g.label })),
      })),
    [railProducts],
  );

  const activeCategoryLabel = React.useMemo(() => {
    if (activeCategory === "all") return null;
    return categories.find((c) => c.slug === activeCategory)?.name ?? null;
  }, [activeCategory, categories]);

  const handleAddToCart = React.useCallback(async (variantId: string) => {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, delta: 1 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not add item to bag.");
    setCart(data.cart);
    return true;
  }, []);

  const handleUpdateCartQuantity = React.useCallback(
    async (variantId: string, delta: number) => {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, delta }),
      });
      if (res.ok) {
        const data = await res.json();
        setCart(data.cart);
      }
    },
    [],
  );

  const handleRemoveCartVariant = React.useCallback(async (variantId: string) => {
    const res = await fetch("/api/cart", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, quantity: 0 }),
    });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  }, []);

  const defaultHeading =
    settings.store_tagline?.trim() || "A clothing rail you can handle, right on the page.";
  const defaultCaption =
    settings.hero_caption?.trim() ||
    "Brush along the rail, slide a hanger, lift a piece to inspect the back & lookbook.";

  return (
    <div
      id="top"
      data-rail-demo
      data-theme-preset={settings.theme_preset || "gallery"}
      className="flex min-h-svh w-full flex-col bg-background text-foreground"
    >
      <SiteHeader
        products={products}
        categories={categories}
        activeCategory={activeCategory}
        onCategoryChange={(slug) => {
          setRequestedItemId(null);
          setActiveCategory(slug);
        }}
        onSelectProduct={(id) => setRequestedItemId(id)}
        cart={cart}
        bagOpen={bagOpen}
        onBagOpenChange={setBagOpen}
        onUpdateCartQuantity={handleUpdateCartQuantity}
        onRemoveCartVariant={handleRemoveCartVariant}
        announcementBar={settings.announcement_bar}
        auth={auth}
      />

      <main className="flex flex-1 flex-col items-center justify-center">
        <ClothingRailHero
          items={railGarments}
          hanger="fitted"
          heading={activeCategoryLabel ? `${activeCategoryLabel} on the rail.` : defaultHeading}
          caption={defaultCaption}
          autoplay={autoplay}
          openItemId={requestedItemId}
          onOpenChange={(idx) => {
            if (idx === null) setRequestedItemId(null);
          }}
          renderDetailAction={(item, closeDetail) => {
            const product = products.find((p) => p.id === item.id);
            if (!product) return null;
            return (
              <DetailPurchaseControls
                product={product}
                onAddToCart={handleAddToCart}
                onOpenBag={() => {
                  closeDetail();
                  setRequestedItemId(null);
                  setBagOpen(true);
                }}
              />
            );
          }}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const first = railGarments[0];
                  if (first) setRequestedItemId(first.id);
                }}
                className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background shadow-sm outline-none transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
              >
                Shop the edit
              </button>
              <Link
                href="/shop"
                className="rounded-full border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                Browse full catalog
              </Link>
              {activeCategory !== "all" && (
                <button
                  type="button"
                  onClick={() => setActiveCategory("all")}
                  className="rounded-full border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Show all pieces
                </button>
              )}
            </div>
          }
        />
      </main>

      <footer className="border-t border-border/60 bg-background px-6 py-5 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <p className="font-medium text-foreground/80">
            {settings.store_name || "DRIP 4"} · {settings.contact_email || "support@drip4.store"}
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/shop" className="hover:text-foreground">
              Catalog
            </Link>
            <Link href="/orders/track" className="hover:text-foreground">
              Track Order
            </Link>
            {footerPages.map((pg) => (
              <Link key={pg.id} href={`/pages/${pg.slug}`} className="hover:text-foreground">
                {pg.title}
              </Link>
            ))}
            <Link href="/account" className="hover:text-foreground">
              Account
            </Link>
            <Link href="/admin" className="hover:text-foreground">
              Store Admin
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
