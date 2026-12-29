"use client";

import * as React from "react";
import { SiteFooter, type FooterPageLink } from "@/components/site-footer";
import { SiteHeader, type HeaderAuthState, type HeaderCategory } from "@/components/site-header";
import type { HydratedCart } from "@/lib/domain/cart-service";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import type {
  StorefrontContactInfo,
  StorefrontDeliverySummary,
} from "@/lib/storefront/shell-data";

interface StoreContextValue {
  cart: HydratedCart | null;
  refreshCart: () => Promise<void>;
  addToCart: (variantId: string, delta?: number) => Promise<void>;
  updateCartQuantity: (variantId: string, delta: number) => Promise<void>;
  removeCartVariant: (variantId: string) => Promise<void>;
  swapCartVariant: (
    oldVariantId: string,
    newVariantId: string,
    quantity: number,
  ) => Promise<void>;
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

export type { FooterPageLink };

export function StoreShell({
  products,
  categories,
  activeCategory = "all",
  announcementBar,
  deliverySummary,
  contact,
  enabledPaymentNames = [],
  storeName = "DRIP 4",
  contactEmail,
  footerPages = [],
  themePreset = "gallery",
  children,
}: {
  products?: HydratedProduct[];
  categories: HeaderCategory[];
  activeCategory?: string;
  announcementBar?: string;
  deliverySummary?: StorefrontDeliverySummary;
  contact?: StorefrontContactInfo;
  enabledPaymentNames?: string[];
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

  const swapCartVariant = React.useCallback(
    async (oldVariantId: string, newVariantId: string, quantity: number) => {
      if (oldVariantId === newVariantId) return;
      await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId: oldVariantId, quantity: 0 }),
      });
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId: newVariantId, delta: quantity }),
      });
      if (res.ok) {
        const data = await res.json();
        setCart(data.cart);
      }
    },
    [],
  );

  const ctxValue = React.useMemo<StoreContextValue>(
    () => ({
      cart,
      refreshCart,
      addToCart,
      updateCartQuantity,
      removeCartVariant,
      swapCartVariant,
      openBag: () => setBagOpen(true),
      auth,
      refreshAuth,
    }),
    [
      cart,
      refreshCart,
      addToCart,
      updateCartQuantity,
      removeCartVariant,
      swapCartVariant,
      auth,
      refreshAuth,
    ],
  );

  const effectiveContact: StorefrontContactInfo = contact ?? {
    email: contactEmail ?? "",
    phone: "",
    whatsapp: "",
    hours: "",
    address: "",
    social: { facebook: "", instagram: "", tiktok: "", youtube: "" },
  };

  return (
    <StoreContext.Provider value={ctxValue}>
      <div
        data-theme-preset={themePreset}
        className="flex min-h-svh w-full flex-col bg-background text-foreground"
      >
        <SiteHeader
          products={products}
          categories={categories}
          activeCategory={activeCategory}
          cart={cart}
          bagOpen={bagOpen}
          onBagOpenChange={setBagOpen}
          onUpdateCartQuantity={updateCartQuantity}
          onRemoveCartVariant={removeCartVariant}
          onSwapCartVariant={swapCartVariant}
          announcementBar={announcementBar}
          deliverySummary={deliverySummary}
          auth={auth}
        />
        <main className="flex-1">{children}</main>
        <SiteFooter
          storeName={storeName}
          categories={categories}
          footerPages={footerPages}
          contact={effectiveContact}
          enabledPaymentNames={enabledPaymentNames}
        />
      </div>
    </StoreContext.Provider>
  );
}
