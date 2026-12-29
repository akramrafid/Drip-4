import type { Metadata } from "next";
import { Suspense } from "react";
import { CartPageClient } from "@/components/cart-page-client";
import { StoreShell } from "@/components/store-shell";
import {
  getCachedFeaturedProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export const metadata: Metadata = {
  title: "Your Bag",
  description: "Review your selected DRIP 4 pieces before checkout.",
  robots: { index: false, follow: false },
};

async function CartContent() {
  const [shell, recommended] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedFeaturedProducts(4),
  ]);

  return (
    <StoreShell
      categories={shell.categories}
      announcementBar={shell.settings.announcement_bar}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      storeName={shell.settings.store_name}
      footerPages={shell.footerPages}
      themePreset={shell.settings.theme_preset}
    >
      <CartPageClient
        products={recommended}
        deliverySummary={shell.deliverySummary}
        contact={shell.contact}
      />
    </StoreShell>
  );
}

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading bag…
        </div>
      }
    >
      <CartContent />
    </Suspense>
  );
}
