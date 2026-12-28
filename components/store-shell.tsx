"use client";

import * as React from "react";
import Link from "next/link";
import { SiteHeader, type HeaderAuthState, type HeaderCategory } from "@/components/site-header";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { HydratedProduct } from "@/lib/domain/catalog-service";

interface StoreContextValue {
  cart: HydratedCart | null;
  refreshCart: () => Promise<void>;
  addToCart: (variantId: string, delta?: number) => Promise<void>;
  openBag: () => void;
  auth: HeaderAuthState;
  refreshAuth: () => Promise<void>;
}

const StoreContext = React.createContext<StoreContextValue | null>(null);

export function useStore() {
  const ctx = React.useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreShell");
  return ctx;
}

export interface FooterPageLink {
  id: string;
  slug: string;
  title: string;
}

export function StoreShell({
  products,
  categories,
  announcementBar,
  storeName = "DRIP 4",
  contactEmail = "support@drip4.store",
  footerPages = [],
  themePreset = "gallery",
  children,
}: {
  products: HydratedProduct[];
  categories: HeaderCategory[];
  announcementBar?: string;
  storeName?: string;
  contactEmail?: string;
  footerPages?: FooterPageLink[];
  themePreset?: string;
  children: React.ReactNode;
}) {
  const [cart, setCart] = React.useState<HydratedCart | null>(null);
  const [bagOpen, setBagOpen] = React.useState(false);
  const [auth, setAuth] = React.useState<HeaderAuthState>({ user: null, isStaff: false });

  const refreshCart = React.useCallback(async () => {
    const res = await fetch("/api/cart", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  }, []);

  const refreshAuth = React.useCallback(async () => {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAuth({ user: data.user, isStaff: Boolean(data.isStaff) });
    }
  }, []);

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

  const addToCart = React.useCallback(async (variantId: string, delta = 1) => {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, delta }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not update bag.");
    setCart(data.cart);
  }, []);

  const updateCartQuantity = React.useCallback(async (variantId: string, delta: number) => {
    const res = await fetch("/api/cart", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, delta }),
    });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  }, []);

  const removeCartVariant = React.useCallback(async (variantId: string) => {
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

  const ctxValue = React.useMemo<StoreContextValue>(
    () => ({
      cart,
      refreshCart,
      addToCart,
      openBag: () => setBagOpen(true),
      auth,
      refreshAuth,
    }),
    [cart, refreshCart, addToCart, auth, refreshAuth],
  );

  return (
    <StoreContext.Provider value={ctxValue}>
      <div
        data-theme-preset={themePreset}
        className="flex min-h-svh w-full flex-col bg-background text-foreground"
      >
        <SiteHeader
          products={products}
          categories={categories}
          activeCategory="all"
          cart={cart}
          bagOpen={bagOpen}
          onBagOpenChange={setBagOpen}
          onUpdateCartQuantity={updateCartQuantity}
          onRemoveCartVariant={removeCartVariant}
          announcementBar={announcementBar}
          auth={auth}
        />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border/60 bg-background px-6 py-5 text-xs text-muted-foreground">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
            <p className="font-medium text-foreground/80">
              {storeName} · {contactEmail}
            </p>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/" className="hover:text-foreground">
                Rail Hero
              </Link>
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
    </StoreContext.Provider>
  );
}
