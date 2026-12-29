import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import {
  ProductDetailClient,
  type ColorSiblingLink,
} from "@/components/product-detail-client";
import { getPublishedProductBySlug } from "@/lib/domain/catalog-service";
import { getFeatureFlagsMap } from "@/lib/domain/feature-flags";
import { listApprovedProductReviews } from "@/lib/domain/reviews-service";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const product = getPublishedProductBySlug(slug);
  if (!product) return { title: "Piece Not Found | DRIP 4" };
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const ogImg = product.frontImage ? `${siteUrl}${product.frontImage}` : undefined;
  return {
    title: product.seoTitle || `${product.name} | DRIP 4`,
    description: product.seoDescription || product.description || undefined,
    openGraph: {
      title: product.seoTitle || `${product.name} | DRIP 4`,
      description: product.seoDescription || product.description || undefined,
      images: ogImg ? [{ url: ogImg }] : undefined,
      type: "website",
    },
  };
}

async function ProductContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ size?: string }>;
}) {
  await connection();
  const { slug } = await params;
  const query = await searchParams;
  const product = getPublishedProductBySlug(slug);
  if (!product) notFound();

  const shell = getStorefrontShellData();
  const featureFlags = getFeatureFlagsMap();
  const initialReviews = listApprovedProductReviews(product.id);

  // Colour siblings sharing styleGroup (Layout 4 #4)
  const colorSiblings: ColorSiblingLink[] = product.styleGroup
    ? shell.products
        .filter((p) => p.styleGroup === product.styleGroup)
        .map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          colorHex: p.colorHex,
          colorName: p.variants[0]?.color || p.name,
        }))
    : [];

  // 4 in-stock products for "Goes well with" (Layout 4 #12)
  const relatedProducts = shell.products
    .filter((p) => p.id !== product.id && p.totalStock > 0)
    .sort((a, b) => {
      const aDiff = a.categoryId !== product.categoryId ? 0 : 1;
      const bDiff = b.categoryId !== product.categoryId ? 0 : 1;
      return aDiff - bDiff;
    })
    .slice(0, 4);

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
    brand: { "@type": "Brand", name: shell.settings.store_name || "DRIP 4" },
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
      products={shell.products}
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
        allProducts={shell.products}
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
