import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { CartPageClient } from "@/components/cart-page-client";
import { StoreShell } from "@/components/store-shell";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

export const metadata: Metadata = {
  title: "Your Bag | DRIP 4",
  description: "Review your selected DRIP 4 pieces before checkout.",
  robots: { index: false, follow: false },
};

async function CartContent() {
  await connection();
  const shell = getStorefrontShellData();

  return (
    <StoreShell
      products={shell.products}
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
        products={shell.products}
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
