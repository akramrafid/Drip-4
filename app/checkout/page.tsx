import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { CheckoutClient } from "@/components/checkout-client";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Complete your DRIP 4 order with Cash on Delivery or online payment in Bangladesh.",
  robots: { index: false, follow: false },
};

async function CheckoutContent() {
  await connection();
  const shell = getStorefrontShellData();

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
      <CheckoutClient />
    </StoreShell>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading checkout…
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
