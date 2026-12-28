import { Suspense } from "react";
import { connection } from "next/server";
import ClothingRailHeroDemo from "@/components/product-rail-gallery-demo";
import {
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";

async function DynamicStorefront() {
  await connection();
  const products = listPublishedProducts();
  const categories = listAllCategories()
    .filter((c) => c.isVisible)
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
  const settings = getStoreSettingsMap();
  const footerPages = listPublishedFooterPages();

  return (
    <ClothingRailHeroDemo
      initialProducts={products}
      categories={categories}
      settings={settings}
      footerPages={footerPages}
    />
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center bg-background text-sm text-muted-foreground">
          Loading DRIP 4…
        </div>
      }
    >
      <DynamicStorefront />
    </Suspense>
  );
}
