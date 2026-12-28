"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, Menu, Minus, Plus, Search, ShoppingBag, X } from "lucide-react";
import { Drip4Logo } from "@/components/drip4-mark";
import {
  formatBDT,
  STORE_CATEGORIES,
  type CategoryId,
  type GarmentSize,
  type StoreGarment,
} from "@/lib/catalog";

export interface BagLineItem {
  key: string;
  garment: StoreGarment;
  size: GarmentSize;
  quantity: number;
}

export interface SiteHeaderProps {
  catalog: StoreGarment[];
  activeCategory: CategoryId;
  onCategoryChange: (category: CategoryId) => void;
  onSelectGarment: (id: string) => void;
  bagItems: BagLineItem[];
  bagOpen: boolean;
  onBagOpenChange: (open: boolean) => void;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearBag: () => void;
}

export function SiteHeader({
  catalog,
  activeCategory,
  onCategoryChange,
  onSelectGarment,
  bagItems,
  bagOpen,
  onBagOpenChange,
  onUpdateQuantity,
  onRemoveItem,
  onClearBag,
}: SiteHeaderProps) {
  const [scrolled, setScrolled] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [orderPlaced, setOrderPlaced] = React.useState(false);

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

  // Global keyboard shortcuts: Cmd/Ctrl+K opens search; Escape closes any open surface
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

  // Focus search input when overlay opens
  React.useEffect(() => {
    if (!searchOpen) return;
    const id = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [searchOpen]);

  // Lock body scroll while drawers or search curtain are open
  React.useEffect(() => {
    if (!searchOpen && !bagOpen && !menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [searchOpen, bagOpen, menuOpen]);

  const showOrderConfirmation = orderPlaced && bagItems.length === 0;

  const categoryCounts = React.useMemo(() => {
    const counts: Record<CategoryId, number> = {
      all: catalog.length,
      "full-sleeves": 0,
      hoodies: 0,
      knitwear: 0,
    };
    for (const item of catalog) {
      counts[item.category] += 1;
    }
    return counts;
  }, [catalog]);

  const filteredSearchItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((item) => {
      const haystack = [
        item.name,
        item.categoryLabel,
        item.description ?? "",
        item.tag ?? "",
        String(item.price),
        ...(item.details ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [catalog, query]);

  const bagCount = React.useMemo(
    () => bagItems.reduce((sum, line) => sum + line.quantity, 0),
    [bagItems],
  );

  const bagSubtotal = React.useMemo(
    () => bagItems.reduce((sum, line) => sum + line.garment.price * line.quantity, 0),
    [bagItems],
  );

  const handleCategoryClick = (category: CategoryId) => {
    onCategoryChange(category);
    setMenuOpen(false);
    setSearchOpen(false);
  };

  const handleBrandReset = () => {
    onCategoryChange("all");
    setSearchOpen(false);
    setMenuOpen(false);
    onBagOpenChange(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSearchSelect = (garment: StoreGarment) => {
    setSearchOpen(false);
    setQuery("");
    if (activeCategory !== "all" && activeCategory !== garment.category) {
      onCategoryChange("all");
    }
    onSelectGarment(garment.id);
  };

  const handleCheckout = () => {
    setOrderPlaced(true);
    onClearBag();
  };

  return (
    <>
      <header
        data-scrolled={scrolled || undefined}
        className={`sticky top-0 z-40 w-full transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled || searchOpen
            ? "border-b border-border/80 bg-background/90 shadow-[0_8px_30px_-20px_oklch(0.145_0_0/0.16)] backdrop-blur-xl supports-[backdrop-filter]:bg-background/80"
            : "border-b border-border/45 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/65"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 lg:h-[76px] lg:px-10">
          {/* Left Zone: Split Fashion-House Category Navigation (Desktop) / Menu Trigger (Mobile) */}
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
              className="inline-flex h-10 items-center gap-2.5 rounded-full px-2 text-foreground/85 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="size-[19px]" strokeWidth={1.6} />
              <span className="hidden text-[13px] font-medium tracking-[-0.01em] sm:inline">
                Menu
              </span>
            </button>

            <nav aria-label="Product categories" className="hidden h-full items-stretch gap-7 lg:flex">
              {STORE_CATEGORIES.map((category) => {
                const isActive = activeCategory === category.id;
                const count = categoryCounts[category.id];
                return (
                  <button
                    key={category.id}
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => handleCategoryClick(category.id)}
                    className={`group relative inline-flex items-center gap-1.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background ${
                      isActive
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{category.label}</span>
                    <span
                      className={`-mt-2 text-[10px] tabular-nums transition-colors ${
                        isActive
                          ? "text-foreground/70"
                          : "text-muted-foreground/65 group-hover:text-foreground/65"
                      }`}
                    >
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
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Center Zone: Architectural DRIP 4 Brand Lockup */}
          <div className="justify-self-center">
            <button
              type="button"
              onClick={handleBrandReset}
              aria-label="DRIP 4 — Show all pieces"
              className="group inline-flex items-center justify-center rounded-lg px-3 py-1.5 outline-none transition-opacity duration-200 hover:opacity-75 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Drip4Logo />
            </button>
          </div>

          {/* Right Zone: Editorial Utility Controls (Search · BDT ৳ · Bag) */}
          <div className="flex items-center gap-1 justify-self-end sm:gap-2 lg:gap-4">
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
              className={`group inline-flex h-10 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:px-3 ${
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

            <span
              aria-label="Currency Bangladeshi Taka"
              className="hidden select-none items-center gap-1.5 border-l border-border/70 pl-4 text-[12px] font-medium tracking-[0.04em] text-muted-foreground lg:inline-flex"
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
              className="group inline-flex h-10 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium tracking-[-0.01em] text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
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

      {/* Full-Width Editorial Search Curtain */}
      {searchOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search DRIP 4 catalog"
            className="fixed inset-0 z-50 flex flex-col"
          >
            <div
              aria-hidden="true"
              onClick={() => setSearchOpen(false)}
              className="animate-in fade-in absolute inset-0 bg-foreground/25 backdrop-blur-sm [animation-duration:200ms] motion-reduce:animate-none"
            />
            <div className="animate-in fade-in slide-in-from-top-2 relative z-10 w-full border-b border-border bg-background shadow-[0_24px_64px_-16px_oklch(0.145_0_0/0.2)] [animation-duration:220ms] motion-reduce:animate-none">
              <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
                {/* Oversized Hairline Search Input Row */}
                <div className="flex items-center gap-4 border-b border-foreground/20 pb-4 transition-colors focus-within:border-foreground">
                  <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search hoodies, Adrenaline sleeves, knitwear, ৳999…"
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
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-4" strokeWidth={1.7} />
                  </button>
                </div>

                {/* Quick Category Filter Bar */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {STORE_CATEGORIES.map((category) => (
                      <button
                        key={category.id}
                        type="button"
                        onClick={() => handleCategoryClick(category.id)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          activeCategory === category.id
                            ? "border-foreground bg-foreground text-background"
                            : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                        }`}
                      >
                        {category.label}{" "}
                        <span className="ml-0.5 tabular-nums opacity-70">
                          {categoryCounts[category.id]}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {filteredSearchItems.length}{" "}
                    {filteredSearchItems.length === 1 ? "piece" : "pieces"}
                  </p>
                </div>

                {/* Live Visual Garment Results */}
                <div className="mt-6 max-h-[58vh] overflow-y-auto pb-2">
                  {filteredSearchItems.length > 0 ? (
                    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                      {filteredSearchItems.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSearchSelect(item)}
                            className="group flex w-full flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background rounded-xl"
                          >
                            <div className="relative flex aspect-[200/270] w-full items-center justify-center overflow-hidden rounded-xl bg-muted/45 p-3 transition-colors duration-200 group-hover:bg-muted/80">
                              {item.image && (
                                <img
                                  src={item.image}
                                  alt={item.name}
                                  className="h-full w-auto object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-[1.03] motion-reduce:transition-none"
                                />
                              )}
                            </div>
                            <div className="mt-2.5 flex items-baseline justify-between gap-2">
                              <span className="truncate text-[13px] font-medium tracking-tight text-foreground">
                                {item.name}
                              </span>
                              <span className="shrink-0 text-[12px] font-medium tabular-nums text-muted-foreground">
                                {formatBDT(item.price)}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[11px] text-muted-foreground">
                              {item.categoryLabel}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <p className="text-sm font-medium text-foreground">
                        No pieces match &ldquo;{query.trim()}&rdquo;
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
                        Show all 6 pieces
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Mobile Left Navigation Drawer */}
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
                <Drip4Logo compact />
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" strokeWidth={1.7} />
                </button>
              </div>

              <nav aria-label="Mobile categories" className="flex flex-1 flex-col gap-1 p-4">
                {STORE_CATEGORIES.map((category) => {
                  const isActive = activeCategory === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => handleCategoryClick(category.id)}
                      className={`flex items-center justify-between rounded-xl px-4 py-3.5 text-left text-base font-medium tracking-tight transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isActive
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                      }`}
                    >
                      <span>{category.label}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {String(categoryCounts[category.id]).padStart(2, "0")}
                      </span>
                    </button>
                  );
                })}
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
                    Search catalog
                  </span>
                  <ArrowRight className="size-4 text-muted-foreground" strokeWidth={1.6} />
                </button>
                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Currency</span>
                  <span className="font-medium text-foreground">BDT ৳</span>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Right Slide-Over Shopping Bag Drawer */}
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
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" strokeWidth={1.7} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {showOrderConfirmation ? (
                  <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                    <span className="flex size-11 items-center justify-center rounded-full bg-foreground text-background">
                      <Check className="size-5" strokeWidth={1.8} />
                    </span>
                    <h3 className="mt-4 text-lg font-medium tracking-tight text-foreground">
                      Order request ready
                    </h3>
                    <p className="mt-1.5 max-w-[28ch] text-sm leading-relaxed text-muted-foreground">
                      Your DRIP 4 selection has been reserved. Connect a checkout provider to
                      finalize live orders.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderPlaced(false);
                        onBagOpenChange(false);
                      }}
                      className="mt-6 rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90"
                    >
                      Back to the rail
                    </button>
                  </div>
                ) : bagItems.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                    <ShoppingBag
                      className="size-9 text-muted-foreground/50"
                      strokeWidth={1.3}
                    />
                    <h3 className="mt-4 text-base font-medium tracking-tight text-foreground">
                      Your bag is empty
                    </h3>
                    <p className="mt-1.5 max-w-[28ch] text-sm leading-relaxed text-muted-foreground">
                      Lift any piece off the rail to inspect the back, lookbook photos, and select a
                      size.
                    </p>
                    <button
                      type="button"
                      onClick={() => onBagOpenChange(false)}
                      className="mt-6 rounded-full border border-border px-5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      Browse the rail
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {bagItems.map((line) => (
                      <li key={line.key} className="flex gap-4 py-4 first:pt-0">
                        <button
                          type="button"
                          onClick={() => {
                            onBagOpenChange(false);
                            onSelectGarment(line.garment.id);
                          }}
                          className="relative flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/45 p-2 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {line.garment.image && (
                            <img
                              src={line.garment.image}
                              alt={line.garment.name}
                              className="h-full w-auto object-contain"
                            />
                          )}
                        </button>

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium tracking-tight text-foreground">
                                {line.garment.name}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Size {line.size} · {formatBDT(line.garment.price)}
                              </p>
                            </div>
                            <p className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                              {formatBDT(line.garment.price * line.quantity)}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between">
                            <div className="inline-flex items-center rounded-full border border-border">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${line.garment.name}`}
                                onClick={() => onUpdateQuantity(line.key, -1)}
                                className="inline-flex size-7 items-center justify-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Minus className="size-3" strokeWidth={1.8} />
                              </button>
                              <span className="min-w-7 text-center text-xs font-medium tabular-nums text-foreground">
                                {line.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase quantity of ${line.garment.name}`}
                                onClick={() => onUpdateQuantity(line.key, 1)}
                                className="inline-flex size-7 items-center justify-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Plus className="size-3" strokeWidth={1.8} />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => onRemoveItem(line.key)}
                              className="text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {bagItems.length > 0 && (
                <div className="border-t border-border/80 bg-background px-6 py-5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-muted-foreground">Subtotal</span>
                    <span className="text-lg font-semibold tracking-tight tabular-nums text-foreground">
                      {formatBDT(bagSubtotal)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Delivery and taxes calculated at checkout.
                  </p>
                  <button
                    type="button"
                    onClick={handleCheckout}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-sm outline-none transition-[transform,opacity] hover:opacity-92 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span>Checkout</span>
                    <span className="tabular-nums opacity-80">· {formatBDT(bagSubtotal)}</span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
