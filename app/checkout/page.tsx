import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { CheckoutClient } from "@/components/checkout-client";
import {
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";

async function CheckoutContent() {
  await connection();
  const products = listPublishedProducts();
  const categories = listAllCategories()
    .filter((c) => c.isVisible)
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
  const settings = getStoreSettingsMap();
  const footerPages = listPublishedFooterPages();

  return (
    <StoreShell
      products={products}
      categories={categories}
      announcementBar={settings.announcement_bar}
      storeName={settings.store_name}
      contactEmail={settings.contact_email}
      footerPages={footerPages}
      themePreset={settings.theme_preset}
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
