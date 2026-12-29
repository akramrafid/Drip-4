import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StoreShell } from "@/components/store-shell";
import {
  ProductDetailClient,
  type ColorSiblingLink,
} from "@/components/product-detail-client";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { buildProductMetadata } from "@/lib/seo/metadata";
import { buildProductJsonLd } from "@/lib/seo/structured-data";
import {
  getCachedApprovedProductReviews,
  getCachedColorSiblings,
  getCachedFeatureFlagsMap,
  getCachedProductBySlug,
  getCachedRelatedProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const product = await getCachedProductBySlug(slug);
  if (!product) return { title: "Piece Not Found | DRIP 4" };
  return buildProductMetadata(product);
}

async function ProductContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ size?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const product = await getCachedProductBySlug(slug);
  if (!product) notFound();

  const [shell, initialReviews, siblingProducts, relatedProducts, featureFlags] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedApprovedProductReviews(product.id),
    product.styleGroup ? getCachedColorSiblings(product.styleGroup) : Promise.resolve([]),
    getCachedRelatedProducts(product.id, product.categoryId, 4),
    getCachedFeatureFlagsMap(),
  ]);

  const colorSiblings: ColorSiblingLink[] = siblingProducts.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    colorHex: p.colorHex,
    colorName: p.variants[0]?.color || p.name,
  }));

  const jsonLd = buildProductJsonLd({
    product,
    storeName: shell.settings.store_name || "DRIP 4",
    deliverySummary: shell.deliverySummary,
    reviews: {
      count: initialReviews.count,
      averageRating: initialReviews.averageRating,
    },
  });

  return (
    <StoreShell
      categories={shell.categories}
      activeCategory={product.categorySlug}
      announcementBar={shell.settings.announcement_bar}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      storeName={shell.settings.store_name}
      footerPages={shell.footerPages}
      themePreset={shell.settings.theme_preset}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <ProductDetailClient
        product={product}
        colorSiblings={colorSiblings}
        relatedProducts={relatedProducts}
        initialReviews={initialReviews}
        reviewsEnabled={featureFlags.reviews_enabled !== false}
        wishlistEnabled={featureFlags.wishlist_enabled !== false}
        initialSizeParam={query.size ?? null}
        deliverySummary={shell.deliverySummary}
        contact={shell.contact}
      />
    </StoreShell>
  );
}

export default function ProductPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ size?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading piece…
        </div>
      }
    >
      <ProductContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
