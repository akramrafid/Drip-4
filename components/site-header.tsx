"use client";

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Menu,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import { Drip4Logo } from "@/components/drip4-mark";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { CompactSearchProduct, HydratedProduct } from "@/lib/domain/catalog-service";
import type { StorefrontDeliverySummary } from "@/lib/storefront/shell-data";

export interface HeaderCategory {
  id: string;
  slug: string;
  name: string;
  count?: number;
}

export interface HeaderAuthState {
  user: { id: string; email: string; fullName: string; role: string } | null;
  isStaff: boolean;
}

export interface SiteHeaderProps {
  products?: HydratedProduct[];
  categories: HeaderCategory[];
  activeCategory: string;
  onCategoryChange?: (categorySlug: string) => void;
  onSelectProduct?: (productId: string) => void;
  cart: HydratedCart | null;
  bagOpen: boolean;
  onBagOpenChange: (open: boolean) => void;
  onUpdateCartQuantity: (variantId: string, delta: number) => void;
  onRemoveCartVariant: (variantId: string) => void;
  onSwapCartVariant?: (oldVariantId: string, newVariantId: string, quantity: number) => void;
  announcementBar?: string;
  deliverySummary?: StorefrontDeliverySummary;
  auth?: HeaderAuthState;
}

export function SiteHeader({
  products = [],
  categories,
  activeCategory,
  onSelectProduct,
  cart,
  bagOpen,
  onBagOpenChange,
  onUpdateCartQuantity,
  onRemoveCartVariant,
  onSwapCartVariant,
  announcementBar,
  deliverySummary,
  auth,
}: SiteHeaderProps) {
  const [scrolled, setScrolled] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [remoteSearchItems, setRemoteSearchItems] = React.useState<CompactSearchProduct[]>([]);
  const [searchLoading, setSearchLoading] = React.useState(false);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const searchTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const bagTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMenuOpen(false);
        onBagOpenChange(false);
        setSearchOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        if (searchOpen) {
          event.preventDefault();
          setSearchOpen(false);
          searchTriggerRef.current?.focus();
        } else if (bagOpen) {
          event.preventDefault();
          onBagOpenChange(false);
          bagTriggerRef.current?.focus();
        } else if (menuOpen) {
          event.preventDefault();
          setMenuOpen(false);
          menuTriggerRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, bagOpen, menuOpen, onBagOpenChange]);

  React.useEffect(() => {
    if (!searchOpen) return;
    const id = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [searchOpen]);

  React.useEffect(() => {
    if (!searchOpen && !bagOpen && !menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [searchOpen, bagOpen, menuOpen]);

  React.useEffect(() => {
    if (!searchOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      const params = new URLSearchParams({ compact: "1", limit: "8" });
      if (query.trim()) params.set("q", query.trim());
      fetch(`/api/products?${params.toString()}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.products)) {
            setRemoteSearchItems(data.products);
          }
        })
        .catch(() => {})
        .finally(() => setSearchLoading(false));
    }, query.trim() ? 160 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, query]);

  const categoryCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    let sum = 0;
    for (const c of categories) {
      if (typeof c.count === "number") {
        counts[c.slug] = c.count;
        sum += c.count;
      }
    }
    counts.all = sum || products.length;
    return counts;
  }, [products.length, categories]);

  const filteredSearchItems: CompactSearchProduct[] = React.useMemo(() => {
    if (remoteSearchItems.length > 0 || query.trim() || products.length === 0) {
      return remoteSearchItems;
    }
    return products.slice(0, 8).map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      categorySlug: p.categorySlug,
      categoryLabel: p.categoryLabel,
      priceFormatted: p.priceFormatted,
      effectivePriceMinor: p.effectivePriceMinor,
      frontImage: p.frontImage,
      totalStock: p.totalStock,
    }));
  }, [remoteSearchItems, query, products]);

  const bagCount = cart?.itemCount ?? 0;
  const bagSubtotalMinor = cart?.subtotalMinor ?? 0;
  const bagLines = cart?.items ?? [];

  const topBarMessage =
    announcementBar?.trim() || deliverySummary?.topBarText?.trim() || "";
  const freeDhakaThreshold = deliverySummary?.dhakaFreeOverMinor ?? null;
  const remainingForFreeDhaka =
    freeDhakaThreshold !== null ? Math.max(0, freeDhakaThreshold - bagSubtotalMinor) : null;

  const handleSearchSelect = (item: CompactSearchProduct) => {
    setSearchOpen(false);
    setQuery("");
    if (onSelectProduct) {
      onSelectProduct(item.id);
    }
  };

  return (
    <>
      {topBarMessage && (
        <div className="w-full bg-foreground px-4 py-1.5 text-center text-[11px] font-medium tracking-[0.04em] text-background">
          {topBarMessage}
        </div>
      )}

      <header
        data-scrolled={scrolled || undefined}
        className={`sticky top-0 z-40 w-full transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled || searchOpen
            ? "border-b border-border/80 bg-background/90 shadow-[0_8px_30px_-20px_oklch(0.145_0_0/0.16)] backdrop-blur-xl supports-[backdrop-filter]:bg-background/80"
            : "border-b border-border/45 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/65"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 lg:h-[76px] lg:px-10">
          {/* Left Zone: Real category links (Desktop) / Menu button (Mobile) */}
          <div className="flex h-full items-center justify-self-start">
            <button
              ref={menuTriggerRef}
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              onClick={() => {
                setSearchOpen(false);
                onBagOpenChange(false);
                setMenuOpen(true);
              }}
              className="inline-flex h-11 min-w-11 items-center gap-2 rounded-full px-2 text-foreground/85 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="size-[19px]" strokeWidth={1.6} />
              <span className="hidden text-[13px] font-medium tracking-[-0.01em] sm:inline">
                Menu
              </span>
            </button>

            <nav aria-label="Product categories" className="hidden h-full items-stretch gap-6 lg:flex">
              <Link
                href="/shop"
                aria-current={activeCategory === "shop-all" ? "page" : undefined}
                className={`group relative inline-flex items-center gap-1.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                  activeCategory === "shop-all"
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>Shop all</span>
                <span className="-mt-2 text-[10px] tabular-nums text-muted-foreground/65">
                  {String(categoryCounts.all ?? products.length).padStart(2, "0")}
                </span>
              </Link>
              {categories.slice(0, 4).map((category) => {
                const isActive = activeCategory === category.slug;
                const count = categoryCounts[category.slug] ?? 0;
                return (
                  <Link
                    key={category.slug}
                    href={`/shop/${category.slug}`}
                    aria-current={isActive ? "page" : undefined}
                    className={`group relative inline-flex items-center gap-1.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{category.name}</span>
                    <span className="-mt-2 text-[10px] tabular-nums text-muted-foreground/65">
                      {String(count).padStart(2, "0")}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-0 -bottom-px h-[1.5px] origin-left bg-foreground transition-transform duration-300 ease-out motion-reduce:transition-none ${
                        isActive
                          ? "scale-x-100"
                          : "scale-x-0 group-hover:scale-x-100 group-hover:bg-foreground/35"
                      }`}
                    />
                  </Link>
                );
              })}
              <Link
                href="/size-guide"
                className="inline-flex items-center text-[13px] font-medium tracking-[-0.01em] text-muted-foreground transition-colors hover:text-foreground"
              >
                Size guide
              </Link>
            </nav>
          </div>

          {/* Center Zone: Architectural DRIP 4 Brand Lockup */}
          <div className="justify-self-center">
            <Link
              href="/"
              aria-label="DRIP 4 Home"
              className="group inline-flex items-center justify-center rounded-lg px-3 py-1.5 outline-none transition-opacity duration-200 hover:opacity-75 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Drip4Logo />
            </Link>
          </div>

          {/* Right Zone: Search · Account · BDT · Bag */}
          <div className="flex items-center gap-1 justify-self-end sm:gap-2 lg:gap-3">
            <button
              ref={searchTriggerRef}
              type="button"
              aria-label="Search pieces"
              aria-expanded={searchOpen}
              onClick={() => {
                setMenuOpen(false);
                onBagOpenChange(false);
                setSearchOpen((prev) => !prev);
              }}
              className={`group inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:px-3 ${
                searchOpen
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <Search className="size-[17px] shrink-0" strokeWidth={1.6} />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden rounded border border-border/80 bg-background/70 px-1.5 py-0.5 text-[10px] font-normal tracking-normal text-muted-foreground xl:inline-block">
                ⌘K
              </kbd>
            </button>

            {auth?.isStaff && (
              <Link
                href="/admin"
                className="hidden h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted lg:inline-flex"
              >
                <ShieldCheck className="size-3.5" strokeWidth={1.7} />
                <span>Admin</span>
              </Link>
            )}

            <Link
              href="/account"
              aria-label={auth?.user ? `Account (${auth.user.fullName})` : "Sign in or account"}
              className="hidden h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.01em] text-muted-foreground outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <User className="size-[17px] shrink-0" strokeWidth={1.6} />
              <span className="hidden xl:inline">
                {auth?.user ? auth.user.fullName.split(" ")[0] : "Account"}
              </span>
            </Link>

            <span
              aria-label="Currency Bangladeshi Taka"
              className="hidden select-none items-center gap-1 border-l border-border/70 pl-3 text-[12px] font-medium tracking-[0.04em] text-muted-foreground lg:inline-flex"
            >
              <span>BDT</span>
              <span className="text-foreground/80">৳</span>
            </span>

            <button
              ref={bagTriggerRef}
              type="button"
              aria-label={`Open shopping bag, ${bagCount} ${bagCount === 1 ? "item" : "items"}`}
              aria-expanded={bagOpen}
              onClick={() => {
                setSearchOpen(false);
                setMenuOpen(false);
                onBagOpenChange(true);
              }}
              className="group inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.01em] text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
            >
              <ShoppingBag className="size-[17px] shrink-0" strokeWidth={1.6} />
              <span className="hidden sm:inline">Bag</span>
              <span
                className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums transition-colors duration-200 ${
                  bagCount > 0
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground group-hover:text-foreground"
                }`}
              >
                {bagCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Search Curtain (all category pills are real <Link> routes) */}
      {searchOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search DRIP 4"
            className="fixed inset-0 z-50 flex flex-col"
          >
            <div
              aria-hidden="true"
              onClick={() => setSearchOpen(false)}
              className="animate-in fade-in absolute inset-0 bg-foreground/25 backdrop-blur-sm [animation-duration:200ms] motion-reduce:animate-none"
            />
            <div className="animate-in fade-in slide-in-from-top-2 relative z-10 w-full border-b border-border bg-background shadow-[0_24px_64px_-16px_oklch(0.145_0_0/0.2)] [animation-duration:220ms] motion-reduce:animate-none">
              <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
                <div className="flex items-center gap-4 border-b border-foreground/20 pb-4 transition-colors focus-within:border-foreground">
                  <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search hoodies, full sleeves, sweaters…"
                    aria-label="Search pieces"
                    className="w-full bg-transparent text-lg font-normal tracking-tight text-foreground placeholder:text-muted-foreground/75 focus:outline-none sm:text-2xl"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        searchInputRef.current?.focus();
                      }}
                      className="shrink-0 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    aria-label="Close search"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-4" strokeWidth={1.7} />
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/shop"
                      onClick={() => setSearchOpen(false)}
                      className="rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
                    >
                      Shop all
                    </Link>
                    {categories.map((category) => (
                      <Link
                        key={category.slug}
                        href={`/shop/${category.slug}`}
                        onClick={() => setSearchOpen(false)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          activeCategory === category.slug
                            ? "border-foreground bg-foreground text-background"
                            : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                        }`}
                      >
                        {category.name}{" "}
                        <span className="ml-0.5 tabular-nums opacity-70">
                          {categoryCounts[category.slug] ?? 0}
                        </span>
                      </Link>
                    ))}
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <Link
                      href="/orders/track"
                      onClick={() => setSearchOpen(false)}
                      className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      Track order
                    </Link>
                    <p className="tabular-nums text-muted-foreground">
                      {filteredSearchItems.length}{" "}
                      {filteredSearchItems.length === 1 ? "piece" : "pieces"}
                    </p>
                  </div>
                </div>

                <div className="mt-6 max-h-[58vh] overflow-y-auto pb-2">
                  {filteredSearchItems.length > 0 ? (
                    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                      {filteredSearchItems.map((item) => {
                        const cardInner = (
                          <>
                            <div className="relative flex aspect-[200/270] w-full items-center justify-center overflow-hidden rounded-xl bg-muted/45 p-3 transition-colors duration-200 group-hover:bg-muted/80">
                              {item.frontImage && (
                                <img
                                  src={item.frontImage}
                                  alt={item.name}
                                  className="h-full w-auto object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-[1.03] motion-reduce:transition-none"
                                />
                              )}
                              {item.totalStock === 0 && (
                                <span className="absolute right-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Sold out
                                </span>
                              )}
                            </div>
                            <div className="mt-2.5 flex items-baseline justify-between gap-2">
                              <span className="truncate text-[13px] font-medium tracking-tight text-foreground">
                                {item.name}
                              </span>
                              <span className="shrink-0 text-[12px] font-medium tabular-nums text-muted-foreground">
                                {item.priceFormatted}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[11px] text-muted-foreground">
                              {item.categoryLabel}
                            </span>
                          </>
                        );
                        return (
                          <li key={item.id}>
                            {onSelectProduct ? (
                              <button
                                type="button"
                                onClick={() => handleSearchSelect(item)}
                                className="group flex w-full flex-col rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
                              >
                                {cardInner}
                              </button>
                            ) : (
                              <Link
                                href={`/products/${item.slug}`}
                                onClick={() => setSearchOpen(false)}
                                className="group flex w-full flex-col rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {cardInner}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <p className="text-sm font-medium text-foreground">
                        {searchLoading
                          ? "Searching pieces…"
                          : query.trim()
                            ? `No pieces match “${query.trim()}”`
                            : "Start typing to search DRIP 4"}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Try searching for &ldquo;Hoodie&rdquo;, &ldquo;Adrenaline&rdquo;,
                        &ldquo;Bredrin&rdquo;, or &ldquo;Sweater&rdquo;.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          searchInputRef.current?.focus();
                        }}
                        className="mt-4 rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        Show all pieces
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Mobile Left Navigation Drawer (Task 4A.1: REAL category <Link>s on every page!) */}
      {menuOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Store navigation"
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <div
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
              className="animate-in fade-in absolute inset-0 bg-foreground/25 backdrop-blur-sm [animation-duration:200ms] motion-reduce:animate-none"
            />
            <div className="animate-in slide-in-from-left relative z-10 flex h-full w-full max-w-[320px] flex-col border-r border-border bg-background shadow-[0_24px_64px_-12px_oklch(0.145_0_0/0.24)] [animation-duration:240ms] motion-reduce:animate-none">
              <div className="flex h-16 items-center justify-between border-b border-border/70 px-5">
                <Link href="/" onClick={() => setMenuOpen(false)}>
                  <Drip4Logo compact />
                </Link>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" strokeWidth={1.7} />
                </button>
              </div>

              <nav aria-label="Mobile menu" className="flex flex-1 flex-col gap-1 overflow-y-auto p-4">
                <Link
                  href="/shop"
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-4 py-3 text-base font-medium tracking-tight transition-colors ${
                    activeCategory === "shop-all"
                      ? "bg-muted text-foreground"
                      : "text-foreground hover:bg-muted/50"
                  }`}
                >
                  <span>Shop all</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {String(categoryCounts.all ?? products.length).padStart(2, "0")}
                  </span>
                </Link>
                {categories.map((category) => {
                  const isActive = activeCategory === category.slug;
                  return (
                    <Link
                      key={category.slug}
                      href={`/shop/${category.slug}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={`flex items-center justify-between rounded-xl px-4 py-3 text-base font-medium tracking-tight transition-colors ${
                        isActive
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                      }`}
                    >
                      <span>{category.name}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {String(categoryCounts[category.slug] ?? 0).padStart(2, "0")}
                      </span>
                    </Link>
                  );
                })}
                <div className="my-2 border-t border-border/60" />
                <Link
                  href="/orders/track"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50"
                >
                  Track order
                </Link>
                <Link
                  href="/size-guide"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50"
                >
                  Size guide
                </Link>
                <Link
                  href="/pages/faq"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50"
                >
                  Help
                </Link>
                <Link
                  href="/account"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50"
                >
                  {auth?.user ? `Account (${auth.user.fullName})` : "Sign in / Account"}
                </Link>
                {auth?.isStaff && (
                  <Link
                    href="/admin"
                    onClick={() => setMenuOpen(false)}
                    className="mt-2 rounded-xl bg-foreground px-4 py-2.5 text-sm font-medium text-background"
                  >
                    Admin Dashboard
                  </Link>
                )}
              </nav>

              <div className="border-t border-border/70 p-5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSearchOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-full border border-border px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span className="inline-flex items-center gap-2">
                    <Search className="size-4 text-muted-foreground" strokeWidth={1.6} />
                    Search pieces
                  </span>
                  <ArrowRight className="size-4 text-muted-foreground" strokeWidth={1.6} />
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Right Slide-Over Shopping Bag Drawer (Layout 5) */}
      {bagOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Shopping bag"
            className="fixed inset-0 z-50 flex justify-end"
          >
            <div
              aria-hidden="true"
              onClick={() => onBagOpenChange(false)}
              className="animate-in fade-in absolute inset-0 bg-foreground/25 backdrop-blur-sm [animation-duration:200ms] motion-reduce:animate-none"
            />
            <div className="animate-in slide-in-from-right relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-border bg-background shadow-[-24px_0_64px_-16px_oklch(0.145_0_0/0.2)] [animation-duration:250ms] motion-reduce:animate-none">
              <div className="flex h-16 items-center justify-between border-b border-border/80 px-6 lg:h-[76px]">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="text-base font-medium tracking-tight text-foreground">
                    Shopping Bag
                  </h2>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {bagCount} {bagCount === 1 ? "piece" : "pieces"}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close shopping bag"
                  onClick={() => onBagOpenChange(false)}
                  className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" strokeWidth={1.7} />
                </button>
              </div>

              {/* Free Dhaka Delivery Bar */}
              {bagLines.length > 0 && remainingForFreeDhaka !== null && (
                <div className="border-b border-border/60 bg-muted/35 px-6 py-2.5 text-xs text-foreground">
                  {remainingForFreeDhaka === 0 ? (
                    <span>You unlocked free Dhaka delivery.</span>
                  ) : (
                    <span>
                      Add <strong>{formatMoneyMinor(remainingForFreeDhaka)}</strong> more for free
                      Dhaka delivery.
                    </span>
                  )}
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {bagLines.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                    <ShoppingBag className="size-9 text-muted-foreground/50" strokeWidth={1.3} />
                    <h3 className="mt-4 text-base font-medium tracking-tight text-foreground">
                      Your bag is empty
                    </h3>
                    <p className="mt-1.5 max-w-[28ch] text-sm leading-relaxed text-muted-foreground">
                      Pick a hoodie, full sleeve, or knit sweater to get started.
                    </p>
                    <Link
                      href="/shop"
                      onClick={() => onBagOpenChange(false)}
                      className="mt-6 rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
                    >
                      Shop all pieces
                    </Link>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {bagLines.map((line) => {
                      const inStockVariants = (line.availableSizes ?? []).filter(
                        (v) => v.inStock || v.variantId === line.variantId,
                      );
                      return (
                        <li key={line.itemId} className="flex gap-4 py-4 first:pt-0">
                          <Link
                            href={`/products/${line.slug}`}
                            onClick={() => onBagOpenChange(false)}
                            className="relative flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/45 p-2 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {line.image && (
                              <img
                                src={line.image}
                                alt={line.name}
                                className="h-full w-auto object-contain"
                              />
                            )}
                          </Link>

                          <div className="flex min-w-0 flex-1 flex-col justify-between">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  href={`/products/${line.slug}`}
                                  onClick={() => onBagOpenChange(false)}
                                  className="block truncate text-sm font-medium tracking-tight text-foreground hover:underline"
                                >
                                  {line.name}
                                </Link>
                                <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                  {onSwapCartVariant && inStockVariants.length > 1 ? (
                                    <label className="inline-flex items-center gap-1">
                                      <span>Size</span>
                                      <select
                                        aria-label={`Change size for ${line.name}`}
                                        value={line.variantId}
                                        onChange={(e) =>
                                          onSwapCartVariant(
                                            line.variantId,
                                            e.target.value,
                                            line.quantity,
                                          )
                                        }
                                        className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
                                      >
                                        {inStockVariants.map((v) => (
                                          <option key={v.variantId} value={v.variantId}>
                                            {v.size}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  ) : (
                                    <span>Size {line.size}</span>
                                  )}
                                  <span>· {formatMoneyMinor(line.unitPriceMinor)}</span>
                                </div>
                              </div>
                              <p className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                                {formatMoneyMinor(line.lineTotalMinor)}
                              </p>
                            </div>

                            <div className="mt-3 flex items-center justify-between">
                              <div className="inline-flex items-center rounded-full border border-border">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${line.name}`}
                                  onClick={() => onUpdateCartQuantity(line.variantId, -1)}
                                  className="inline-flex size-8 items-center justify-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Minus className="size-3" strokeWidth={1.8} />
                                </button>
                                <span className="min-w-7 text-center text-xs font-medium tabular-nums text-foreground">
                                  {line.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${line.name}`}
                                  onClick={() => onUpdateCartQuantity(line.variantId, 1)}
                                  className="inline-flex size-8 items-center justify-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Plus className="size-3" strokeWidth={1.8} />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => onRemoveCartVariant(line.variantId)}
                                className="text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {bagLines.length > 0 && (
                <div className="border-t border-border/80 bg-background px-6 py-5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-muted-foreground">Subtotal</span>
                    <span className="text-lg font-semibold tracking-tight tabular-nums text-foreground">
                      {formatMoneyMinor(bagSubtotalMinor)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {deliverySummary && deliverySummary.minDeliveryMinor > 0
                      ? `Delivery from ${formatMoneyMinor(deliverySummary.minDeliveryMinor)}. `
                      : ""}
                    Delivery and discounts are added at checkout.
                  </p>
                  <div className="mt-4 flex flex-col gap-2">
                    <Link
                      href="/checkout"
                      onClick={() => onBagOpenChange(false)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-sm outline-none transition-[transform,opacity] hover:opacity-92 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      <span>Proceed to Checkout</span>
                      <span className="tabular-nums opacity-80">
                        · {formatMoneyMinor(bagSubtotalMinor)}
                      </span>
                    </Link>
                    <Link
                      href="/cart"
                      onClick={() => onBagOpenChange(false)}
                      className="inline-flex w-full items-center justify-center rounded-full border border-border px-5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      View full bag
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
