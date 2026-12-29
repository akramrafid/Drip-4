import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { ProductDetailClient } from "@/components/product-detail-client";
import {
  getPublishedProductBySlug,
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";
import { getFeatureFlagsMap } from "@/lib/domain/feature-flags";
import { listApprovedProductReviews } from "@/lib/domain/reviews-service";
import { serializeJsonLd } from "@/lib/seo/json-ld";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const product = getPublishedProductBySlug(slug);
  if (!product) return { title: "Piece Not Found — DRIP 4" };
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const ogImg = product.frontImage ? `${siteUrl}${product.frontImage}` : undefined;
  return {
    title: product.seoTitle || `${product.name} — DRIP 4`,
    description: product.seoDescription || product.description || undefined,
    openGraph: {
      title: product.seoTitle || `${product.name} — DRIP 4`,
      description: product.seoDescription || product.description || undefined,
      images: ogImg ? [{ url: ogImg }] : undefined,
      type: "website",
    },
  };
}

async function ProductContent({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const product = getPublishedProductBySlug(slug);
  if (!product) notFound();

  const products = listPublishedProducts();
  const categories = listAllCategories()
    .filter((c) => c.isVisible)
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
  const settings = getStoreSettingsMap();
  const footerPages = listPublishedFooterPages();
  const featureFlags = getFeatureFlagsMap();
  const initialReviews = listApprovedProductReviews(product.id);

  const relatedProducts = products
    .filter((p) => p.id !== product.id)
    .sort((a, b) => {
      const aSame = a.categoryId === product.categoryId ? 0 : 1;
      const bSame = b.categoryId === product.categoryId ? 0 : 1;
      return aSame - bSame;
    })
    .slice(0, 3);

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    image: [
      ...(product.frontImage ? [`${siteUrl}${product.frontImage}`] : []),
      ...product.gallery.map((g) => `${siteUrl}${g.src}`),
    ],
    sku: product.variants[0]?.sku,
    brand: { "@type": "Brand", name: settings.store_name || "DRIP 4" },
    offers: {
      "@type": "Offer",
      url: `${siteUrl}/products/${product.slug}`,
      priceCurrency: "BDT",
      price: (product.effectivePriceMinor / 100).toFixed(2),
      availability:
        product.totalStock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
    ...(initialReviews.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: initialReviews.averageRating,
            reviewCount: initialReviews.count,
          },
        }
      : {}),
  };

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <ProductDetailClient
        product={product}
        relatedProducts={relatedProducts}
        allProducts={products}
        initialReviews={initialReviews}
        reviewsEnabled={featureFlags.reviews_enabled !== false}
        wishlistEnabled={featureFlags.wishlist_enabled !== false}
      />
    </StoreShell>
  );
}

export default function ProductPage(props: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading piece…
        </div>
      }
    >
      <ProductContent params={props.params} />
    </Suspense>
  );
}
