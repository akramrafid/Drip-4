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
import { Drip4Logo3D } from "@/components/drip4-logo-3d";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { CompactSearchProduct, HydratedProduct } from "@/lib/domain/catalog-service";
import type { StorefrontDeliverySummary } from "@/lib/storefront/shell-data";
import "@/styles/glass-header.css";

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
  const leftCausticRef = React.useRef<HTMLDivElement | null>(null);
  const rightCausticRef = React.useRef<HTMLDivElement | null>(null);

  const moveCaustic = (
    ref: React.RefObject<HTMLDivElement | null>,
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (event.pointerType !== "mouse" || !ref.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    ref.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    ref.current.style.opacity = "0.9";
  };

  const hideCaustic = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (!ref.current) return;
    ref.current.style.opacity = "0";
  };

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
        <div className="w-full border-b border-border/60 bg-foreground/[0.03] px-4 py-1.5 text-center text-[11px] font-medium tracking-[0.06em] text-foreground/75">
          {topBarMessage}
        </div>
      )}

      <header
        data-scrolled={scrolled || searchOpen ? "true" : undefined}
        className={`d4-header-wrap pointer-events-none sticky top-0 z-40 w-full transition-[padding] duration-300 ease-out ${
          scrolled
            ? "px-3 pt-2 pb-1.5 sm:px-5 lg:px-8"
            : "px-3 pt-3 pb-1.5 sm:px-5 sm:pt-3.5 lg:px-10"
        }`}
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          {/* LEFT WING: Smoked 3D Glass Navigation Slab (Desktop) / Smoked 3D Menu Slab (Mobile) */}
          <div className="pointer-events-auto justify-self-start">
            <div
              onPointerMove={(e) => moveCaustic(leftCausticRef, e)}
              onPointerLeave={() => hideCaustic(leftCausticRef)}
              className="d4-glass-wing p-1 sm:p-1.5"
            >
              <div aria-hidden="true" className="d4-wing-sheen">
                <div ref={leftCausticRef} className="d4-wing-caustic" />
              </div>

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
                className="d4-wing-btn !h-9 !px-2.5 text-white/90 outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:!px-3 lg:hidden"
              >
                <Menu className="size-[17px]" strokeWidth={1.7} />
                <span className="hidden text-[12.5px] font-medium sm:inline">Menu</span>
              </button>

              <nav
                aria-label="Product categories"
                className="hidden items-center gap-0.5 lg:flex"
              >
                <Link
                  href="/shop"
                  aria-current={activeCategory === "shop-all" ? "page" : undefined}
                  data-active={activeCategory === "shop-all" ? "true" : undefined}
                  className="d4-wing-link outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  <span>Shop all</span>
                  <span className="-mt-1.5 text-[9.5px] tabular-nums opacity-55">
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
                      data-active={isActive ? "true" : undefined}
                      className="d4-wing-link outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    >
                      <span>{category.name}</span>
                      <span className="-mt-1.5 text-[9.5px] tabular-nums opacity-55">
                        {String(count).padStart(2, "0")}
                      </span>
                    </Link>
                  );
                })}
                <span aria-hidden="true" className="d4-wing-divider mx-1 hidden xl:block" />
                <Link
                  href="/size-guide"
                  className="d4-wing-link hidden outline-none focus-visible:ring-2 focus-visible:ring-white/60 xl:inline-flex"
                >
                  Size guide
                </Link>
              </nav>
            </div>
          </div>

          {/* CENTER STAGE: Free-Floating Continuous 3D Animated Original DRIP 4 Logo */}
          <div className="pointer-events-auto justify-self-center">
            <div className="d4-center-stage">
              <Link
                href="/"
                aria-label="DRIP 4 Home"
                className="inline-flex items-center justify-center rounded-xl px-1.5 py-0.5 outline-none transition-transform duration-150 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Drip4Logo3D />
              </Link>
            </div>
          </div>

          {/* RIGHT WING: Smoked 3D Glass Utility Bar + Flush Machined Crystal Bag End-Cap */}
          <div className="pointer-events-auto justify-self-end">
            <div
              onPointerMove={(e) => moveCaustic(rightCausticRef, e)}
              onPointerLeave={() => hideCaustic(rightCausticRef)}
              className="d4-glass-wing gap-0.5 p-1 sm:gap-1 sm:p-1.5"
            >
              <div aria-hidden="true" className="d4-wing-sheen">
                <div ref={rightCausticRef} className="d4-wing-caustic" />
              </div>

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
                className={`d4-wing-btn !h-9 outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  searchOpen ? "!bg-white/15 !text-white" : ""
                }`}
              >
                <Search className="size-[15px] shrink-0" strokeWidth={1.75} />
                <span className="hidden md:inline">Search</span>
                <kbd className="d4-wing-keycap hidden xl:inline-flex">⌘K</kbd>
              </button>

              {auth?.isStaff && (
                <>
                  <span aria-hidden="true" className="d4-wing-divider hidden lg:block" />
                  <Link
                    href="/admin"
                    className="d4-wing-btn hidden !h-9 !text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60 lg:inline-flex"
                  >
                    <ShieldCheck className="size-3.5" strokeWidth={1.8} />
                    <span>Admin</span>
                  </Link>
                </>
              )}

              <span aria-hidden="true" className="d4-wing-divider hidden sm:block" />

              <Link
                href="/account"
                aria-label={auth?.user ? `Account (${auth.user.fullName})` : "Sign in or account"}
                className="d4-wing-btn hidden !h-9 outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:inline-flex"
              >
                <User className="size-[15px] shrink-0" strokeWidth={1.75} />
                <span className="hidden xl:inline">
                  {auth?.user ? auth.user.fullName.split(" ")[0] : "Account"}
                </span>
              </Link>

              <span
                aria-label="Currency Bangladeshi Taka"
                className="relative z-10 hidden select-none items-center gap-1 border-l border-white/12 pl-2.5 pr-1.5 text-[11px] font-medium tracking-[0.06em] text-white/60 xl:inline-flex"
              >
                <span>BDT</span>
                <span className="text-white/90">৳</span>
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
                className="d4-wing-bag !h-9 outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-zinc-900"
              >
                <ShoppingBag className="size-[15px] shrink-0" strokeWidth={1.85} />
                <span className="hidden sm:inline">Bag</span>
                <span
                  className={`inline-flex min-w-[19px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none tabular-nums transition-colors duration-200 ${
                    bagCount > 0
                      ? "bg-zinc-950 text-white"
                      : "bg-zinc-950/12 text-zinc-900"
                  }`}
                >
                  {bagCount}
                </span>
              </button>
            </div>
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
            <div className="d4-glass-overlay-panel animate-in fade-in slide-in-from-top-2 relative z-10 mx-auto mt-2.5 w-[calc(100%-24px)] max-w-[1400px] rounded-[26px] border border-white/70 [animation-duration:220ms] motion-reduce:animate-none dark:border-white/15">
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
            <div className="d4-glass-overlay-panel animate-in slide-in-from-left relative z-10 flex h-full w-full max-w-[320px] flex-col border-r border-white/60 [animation-duration:240ms] motion-reduce:animate-none dark:border-white/12">
              <div className="flex h-16 items-center justify-between border-b border-border/70 px-5">
                <Link href="/" onClick={() => setMenuOpen(false)}>
                  <Drip4Logo3D compact interactive={false} />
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
            <div className="d4-glass-overlay-panel animate-in slide-in-from-right relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-white/60 [animation-duration:250ms] motion-reduce:animate-none dark:border-white/12">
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
