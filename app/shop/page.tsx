import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { ShopClient } from "@/components/shop-client";
import {
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";

async function ShopContent({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  await connection();
  const params = await searchParams;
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
      <ShopClient
        products={products}
        categories={categories}
        initialCategory={params.category || "all"}
      />
    </StoreShell>
  );
}

export default function ShopPage(props: { searchParams: Promise<{ category?: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading catalog…
        </div>
      }
    >
      <ShopContent searchParams={props.searchParams} />
    </Suspense>
  );
}
