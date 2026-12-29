"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, Search } from "lucide-react";
import type { HeaderCategory } from "@/components/site-header";
import { useStore } from "@/components/store-shell";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";

export function ShopClient({
  products,
  categories,
  initialCategory = "all",
}: {
  products: HydratedProduct[];
  categories: HeaderCategory[];
  initialCategory?: string;
}) {
  const { auth } = useStore();
  const [category, setCategory] = React.useState(initialCategory);
  const [sizeFilter, setSizeFilter] = React.useState<string>("all");
  const [priceFilter, setPriceFilter] = React.useState<"all" | "under_1000" | "1000_1500" | "over_1500">("all");
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<"featured" | "price_asc" | "price_desc">("featured");
  const [inStockOnly, setInStockOnly] = React.useState(false);
  const [wishlistIds, setWishlistIds] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (!auth.user) return;
    let active = true;
    fetch("/api/account/wishlist", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.productIds)) {
          setWishlistIds(data.productIds);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.user]);

  const toggleWishlist = async (e: React.MouseEvent, productId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!auth.user) return;
    const saved = wishlistIds.includes(productId);
    const res = await fetch("/api/account/wishlist", {
      method: saved ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId }),
    });
    if (res.ok) {
      const data = await res.json();
      setWishlistIds(data.productIds ?? []);
    }
  };

  const allSizes = React.useMemo(() => {
    const s = new Set<string>();
    for (const p of products) {
      for (const v of p.variants) s.add(v.size);
    }
    return [...s];
  }, [products]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = products;
    if (category !== "all") list = list.filter((p) => p.categorySlug === category);
    if (sizeFilter !== "all") {
      list = list.filter((p) =>
        p.variants.some((v) => v.size === sizeFilter && v.inStock),
      );
    }
    if (priceFilter === "under_1000") {
      list = list.filter((p) => p.effectivePriceMinor <= 100000);
    } else if (priceFilter === "1000_1500") {
      list = list.filter((p) => p.effectivePriceMinor >= 100000 && p.effectivePriceMinor <= 150000);
    } else if (priceFilter === "over_1500") {
      list = list.filter((p) => p.effectivePriceMinor > 150000);
    }
    if (inStockOnly) list = list.filter((p) => p.totalStock > 0);
    if (q) {
      list = list.filter((p) =>
        `${p.name} ${p.categoryLabel} ${p.description ?? ""} ${p.details.join(" ")}`
          .toLowerCase()
          .includes(q),
      );
    }
    if (sort === "price_asc") {
      list = [...list].sort((a, b) => a.effectivePriceMinor - b.effectivePriceMinor);
    } else if (sort === "price_desc") {
      list = [...list].sort((a, b) => b.effectivePriceMinor - a.effectivePriceMinor);
    }
    return list;
  }, [products, category, sizeFilter, priceFilter, query, sort, inStockOnly]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-6 border-b border-border/70 pb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            Full Catalog
          </h1>
          <p className="mt-2 max-w-[52ch] text-sm text-muted-foreground">
            Every live piece currently published in the DRIP 4 store, synced directly with real
            inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.6}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter pieces…"
              className="h-10 rounded-full border border-border bg-background pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by size"
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            className="h-10 rounded-full border border-border bg-background px-3.5 text-xs text-foreground"
          >
            <option value="all">All sizes</option>
            {allSizes.map((s) => (
              <option key={s} value={s}>
                Size {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by price"
            value={priceFilter}
            onChange={(e) =>
              setPriceFilter(e.target.value as "all" | "under_1000" | "1000_1500" | "over_1500")
            }
            className="h-10 rounded-full border border-border bg-background px-3.5 text-xs text-foreground"
          >
            <option value="all">Any price</option>
            <option value="under_1000">Up to ৳1,000</option>
            <option value="1000_1500">৳1,000 – ৳1,500</option>
            <option value="over_1500">Over ৳1,500</option>
          </select>

          <select
            aria-label="Sort products"
            value={sort}
            onChange={(e) => setSort(e.target.value as "featured" | "price_asc" | "price_desc")}
            className="h-10 rounded-full border border-border bg-background px-3.5 text-xs text-foreground"
          >
            <option value="featured">Featured order</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>

          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="accent-foreground"
            />
            In stock
          </label>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[{ id: "all", slug: "all", name: "All" }, ...categories].map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCategory(c.slug)}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${
                category === c.slug
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          Showing {filtered.length} {filtered.length === 1 ? "piece" : "pieces"}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-16 flex flex-col items-center justify-center rounded-2xl border border-border/70 py-16 text-center">
          <p className="text-sm font-medium text-foreground">No pieces match your current filters.</p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setSizeFilter("all");
              setPriceFilter("all");
              setQuery("");
              setInStockOnly(false);
            }}
            className="mt-4 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => {
            const isSaved = wishlistIds.includes(product.id);
            return (
              <Link
                key={product.id}
                href={`/products/${product.slug}`}
                className="group flex flex-col rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl bg-muted/40 p-6 transition-colors duration-200 group-hover:bg-muted/70">
                  {product.frontImage && (
                    <img
                      src={product.frontImage}
                      alt={product.name}
                      className="h-full w-auto object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-[1.03]"
                    />
                  )}
                  {auth.user && (
                    <button
                      type="button"
                      onClick={(e) => void toggleWishlist(e, product.id)}
                      aria-label={isSaved ? "Remove from wishlist" : "Add to wishlist"}
                      className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-background/85 backdrop-blur-sm transition-colors hover:bg-background"
                    >
                      <Heart
                        className={`size-3.5 ${isSaved ? "fill-foreground text-foreground" : "text-muted-foreground"}`}
                      />
                    </button>
                  )}
                  {product.totalStock === 0 && (
                    <span className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-[11px] font-medium text-muted-foreground">
                      Sold out
                    </span>
                  )}
                </div>
                <div className="mt-3.5 flex items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-base font-medium tracking-tight text-foreground">
                      {product.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {product.categoryLabel} ·{" "}
                      {product.variants
                        .filter((v) => v.inStock)
                        .map((v) => v.size)
                        .join(" / ") || "Out of stock"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {product.priceFormatted}
                    </span>
                    {product.isOnSale && product.compareAtPriceMinor !== null && (
                      <span className="ml-1.5 text-xs tabular-nums text-muted-foreground line-through">
                        {formatMoneyMinor(product.compareAtPriceMinor)}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
