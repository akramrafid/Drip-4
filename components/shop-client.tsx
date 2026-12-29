"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, Search, SlidersHorizontal, X } from "lucide-react";
import type { HeaderCategory } from "@/components/site-header";
import { useStore } from "@/components/store-shell";
import type { FaqEntry, HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";

const BLOCKED_LOOKBOOK_URLS = new Set([
  "/lookbook/bredrin-hoodie-side.jpeg",
  "/lookbook/adrenaline-duo-hanger.jpeg",
  "/lookbook/chocolate-hoodie-side.jpeg",
]);

export interface ShopClientProps {
  products: HydratedProduct[];
  categories: HeaderCategory[];
  activeCategorySlug?: string | null;
  heading: string;
  intro: string;
  buyingGuide?: string | null;
  faqs?: FaqEntry[];
  currentPage?: number;
  totalPages?: number;
  totalCount?: number;
  basePath?: string;
}

export function ShopClient({
  products,
  categories,
  activeCategorySlug = null,
  heading,
  intro,
  buyingGuide,
  faqs = [],
  currentPage = 1,
  totalPages = 1,
  totalCount,
  basePath = "/shop",
}: ShopClientProps) {
  const { auth } = useStore();
  const [sizeFilter, setSizeFilter] = React.useState<string>("all");
  const [colorFilter, setColorFilter] = React.useState<string>("all");
  const [priceFilter, setPriceFilter] = React.useState<
    "all" | "under_1000" | "1000_1500" | "over_1500"
  >("all");
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<"featured" | "price_asc" | "price_desc">("featured");
  const [inStockOnly, setInStockOnly] = React.useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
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

  const allColors = React.useMemo(() => {
    const c = new Set<string>();
    for (const p of products) {
      for (const v of p.variants) {
        if (v.color && v.color !== "Default" && v.color !== "Standard") c.add(v.color);
      }
    }
    return [...c].sort();
  }, [products]);

  const hasActiveFilters =
    sizeFilter !== "all" ||
    colorFilter !== "all" ||
    priceFilter !== "all" ||
    query.trim() !== "" ||
    inStockOnly;

  const clearFilters = () => {
    setSizeFilter("all");
    setColorFilter("all");
    setPriceFilter("all");
    setQuery("");
    setInStockOnly(false);
    setSort("featured");
  };

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = products;
    if (sizeFilter !== "all") {
      list = list.filter((p) => p.variants.some((v) => v.size === sizeFilter && v.inStock));
    }
    if (colorFilter !== "all") {
      list = list.filter((p) => p.variants.some((v) => v.color === colorFilter));
    }
    if (priceFilter === "under_1000") {
      list = list.filter((p) => p.effectivePriceMinor <= 100000);
    } else if (priceFilter === "1000_1500") {
      list = list.filter(
        (p) => p.effectivePriceMinor >= 100000 && p.effectivePriceMinor <= 150000,
      );
    } else if (priceFilter === "over_1500") {
      list = list.filter((p) => p.effectivePriceMinor > 150000);
    }
    if (inStockOnly) list = list.filter((p) => p.totalStock > 0);
    if (q) {
      list = list.filter((p) =>
        `${p.name} ${p.categoryLabel} ${p.description ?? ""} ${p.details.join(" ")} ${p.variants.map((v) => v.color).join(" ")}`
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
  }, [products, sizeFilter, colorFilter, priceFilter, query, sort, inStockOnly]);

  const filterControls = (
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
          placeholder="Search this list…"
          aria-label="Search pieces"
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

      {allColors.length > 0 && (
        <select
          aria-label="Filter by colour"
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value)}
          className="h-10 rounded-full border border-border bg-background px-3.5 text-xs text-foreground"
        >
          <option value="all">All colours</option>
          {allColors.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}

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

      {hasActiveFilters && (
        <button
          type="button"
          onClick={clearFilters}
          className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Clear filters
        </button>
      )}
    </div>
  );

  const otherCategories = categories.filter((c) => c.slug !== activeCategorySlug);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      {/* 1. Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          {activeCategorySlug ? (
            <>
              <li>
                <Link href="/shop" className="hover:text-foreground">
                  Shop
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-medium text-foreground">{heading}</li>
            </>
          ) : (
            <li className="font-medium text-foreground">{heading}</li>
          )}
        </ol>
      </nav>

      {/* H1 & Category Intro */}
      <div className="mt-4 border-b border-border/70 pb-7">
        <h1 className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
          {heading}
        </h1>
        <p className="mt-2.5 max-w-[66ch] text-sm leading-relaxed text-muted-foreground">
          {intro}
        </p>

        {/* Real Category <Link> Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/shop"
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${
              !activeCategorySlug
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground"
            }`}
          >
            Shop all
          </Link>
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/shop/${c.slug}`}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${
                activeCategorySlug === c.slug
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground"
              }`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      {/* 2. Count, Sort & Filters (Mobile bottom drawer + Desktop inline) */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs tabular-nums text-muted-foreground">
          Showing {filtered.length}
          {typeof totalCount === "number" && !hasActiveFilters && totalCount > filtered.length
            ? ` of ${totalCount}`
            : ""}{" "}
          {filtered.length === 1 ? "piece" : "pieces"}
        </p>

        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-xs font-medium text-foreground"
          >
            <SlidersHorizontal className="size-3.5" />
            Filters{hasActiveFilters ? " (active)" : ""}
          </button>
          <select
            aria-label="Sort products mobile"
            value={sort}
            onChange={(e) => setSort(e.target.value as "featured" | "price_asc" | "price_desc")}
            className="h-10 rounded-full border border-border bg-background px-3 text-xs text-foreground"
          >
            <option value="featured">Featured</option>
            <option value="price_asc">Price: Low–High</option>
            <option value="price_desc">Price: High–Low</option>
          </select>
        </div>

        <div className="hidden lg:block">{filterControls}</div>
      </div>

      {/* Mobile Bottom Sheet for Filters */}
      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter pieces"
          className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden"
        >
          <div className="w-full rounded-t-2xl border-t border-border bg-background p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <h2 className="text-sm font-medium">Filter pieces</h2>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFiltersOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">{filterControls}</div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="mt-5 h-11 w-full rounded-full bg-foreground text-sm font-medium text-background"
            >
              Show {filtered.length} {filtered.length === 1 ? "piece" : "pieces"}
            </button>
          </div>
        </div>
      )}

      {/* 3. Product Grid: 2 per row on phone, 3–4 on desktop */}
      {filtered.length === 0 ? (
        <div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-border/70 py-16 text-center">
          <p className="text-sm font-medium text-foreground">
            No pieces match your current filters.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Clear your filters to see everything in {heading}.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 rounded-full bg-foreground px-5 py-2 text-xs font-medium text-background"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((product) => {
            const isSaved = wishlistIds.includes(product.id);
            const hoverImg =
              product.backImage ||
              product.gallery.find((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src))?.src ||
              null;
            const inStockSizes = product.variants.filter((v) => v.inStock).map((v) => v.size);

            return (
              <Link
                key={product.id}
                href={`/products/${product.slug}`}
                className="group flex flex-col rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl bg-muted/40 p-4 transition-colors duration-200 group-hover:bg-muted/70 sm:p-6">
                  {product.frontImage && (
                    <img
                      src={product.frontImage}
                      alt={product.name}
                      className={`h-full w-auto object-contain transition-all duration-300 ${
                        hoverImg ? "group-hover:opacity-0" : "group-hover:scale-[1.03]"
                      }`}
                    />
                  )}
                  {hoverImg && (
                    <img
                      src={hoverImg}
                      alt={`${product.name} alternate view`}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-4 m-auto h-[calc(100%-2rem)] w-auto object-contain opacity-0 transition-opacity duration-300 group-hover:opacity-100 sm:inset-6 sm:h-[calc(100%-3rem)]"
                    />
                  )}
                  {auth.user && (
                    <button
                      type="button"
                      onClick={(e) => void toggleWishlist(e, product.id)}
                      aria-label={isSaved ? "Remove from wishlist" : "Add to wishlist"}
                      className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full bg-background/85 backdrop-blur-sm transition-colors hover:bg-background"
                    >
                      <Heart
                        className={`size-3.5 ${isSaved ? "fill-foreground text-foreground" : "text-muted-foreground"}`}
                      />
                    </button>
                  )}
                  {product.totalStock === 0 && (
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                      Sold out
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-medium tracking-tight text-foreground sm:text-base">
                      {product.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {inStockSizes.length > 0 ? inStockSizes.join(" · ") : "Sold out"}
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

      {/* 4. Real Link Pagination (24 per page) */}
      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-10 flex items-center justify-center gap-2 text-xs"
        >
          {currentPage > 1 && (
            <Link
              href={currentPage === 2 ? basePath : `${basePath}?page=${currentPage - 1}`}
              className="rounded-full border border-border px-4 py-2 font-medium text-foreground hover:bg-muted"
            >
              Previous
            </Link>
          )}
          {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
            <Link
              key={pageNum}
              href={pageNum === 1 ? basePath : `${basePath}?page=${pageNum}`}
              aria-current={pageNum === currentPage ? "page" : undefined}
              className={`inline-flex size-9 items-center justify-center rounded-full border font-medium ${
                pageNum === currentPage
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-foreground hover:bg-muted"
              }`}
            >
              {pageNum}
            </Link>
          ))}
          {currentPage < totalPages && (
            <Link
              href={`${basePath}?page=${currentPage + 1}`}
              className="rounded-full border border-border px-4 py-2 font-medium text-foreground hover:bg-muted"
            >
              Next
            </Link>
          )}
        </nav>
      )}

      {/* 5. Buying Guide, FAQs, Other Categories & Size Guide */}
      <section className="mt-16 space-y-8 border-t border-border/70 pt-10">
        {buyingGuide && (
          <div className="max-w-3xl space-y-2">
            <h2 className="text-lg font-medium tracking-tight text-foreground">
              Buying guide: {heading}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{buyingGuide}</p>
          </div>
        )}

        {faqs.length > 0 && (
          <div className="max-w-3xl space-y-3">
            <h2 className="text-lg font-medium tracking-tight text-foreground">
              Questions about {heading.toLowerCase()}
            </h2>
            <div className="divide-y divide-border/80 rounded-2xl border border-border">
              {faqs.map((item) => (
                <details key={item.question} className="group px-5 py-3.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-foreground">
                    <span>{item.question}</span>
                    <span className="text-muted-foreground group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 text-xs">
          <span className="text-muted-foreground">Explore more:</span>
          {otherCategories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/shop/${cat.slug}`}
              className="rounded-full border border-border px-3.5 py-1.5 font-medium text-foreground hover:bg-muted"
            >
              {cat.name}
            </Link>
          ))}
          <Link
            href="/size-guide"
            className="rounded-full border border-border px-3.5 py-1.5 font-medium text-foreground hover:bg-muted"
          >
            Size guide
          </Link>
        </div>
      </section>
    </div>
  );
}
