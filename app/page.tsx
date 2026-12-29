import type { Metadata } from "next";
import { Suspense } from "react";
import { HomeSections, type HomeApprovedReview } from "@/components/home-sections";
import ClothingRailHeroDemo from "@/components/product-rail-gallery-demo";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { DEFAULT_OG_IMAGE, toAbsoluteMediaUrl } from "@/lib/seo/metadata";
import { buildHomeJsonLd } from "@/lib/seo/structured-data";
import {
  getCachedFeaturedApprovedReviews,
  getCachedFeaturedProducts,
  getCachedRailProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export const metadata: Metadata = {
  title: { absolute: "DRIP 4 | Streetwear Hoodies & Full Sleeves in Bangladesh" },
  description:
    "Shop DRIP 4 hoodies, full sleeves and knit sweaters from Sylhet. Cash on delivery, with home delivery across Bangladesh.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "DRIP 4 | Streetwear Hoodies & Full Sleeves in Bangladesh",
    description:
      "Shop DRIP 4 hoodies, full sleeves and knit sweaters from Sylhet. Cash on delivery, with home delivery across Bangladesh.",
    url: "/",
    type: "website",
    images: [{ url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE) }],
  },
};

async function DynamicStorefront() {
  const [shell, railProducts, featuredProducts, rawReviews] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedRailProducts(12),
    getCachedFeaturedProducts(6),
    getCachedFeaturedApprovedReviews(6),
  ]);

  const approvedReviews: HomeApprovedReview[] = rawReviews;
  const homeJsonLd = buildHomeJsonLd({
    storeName: shell.settings.store_name || "DRIP 4",
    contact: shell.contact,
    deliverySummary: shell.deliverySummary,
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(homeJsonLd) }}
      />
      <ClothingRailHeroDemo
        initialProducts={railProducts}
        categories={shell.categories}
        settings={shell.settings}
        footerPages={shell.footerPages}
        deliverySummary={shell.deliverySummary}
        contact={shell.contact}
        enabledPaymentNames={shell.enabledPaymentNames}
        belowRailContent={
          <HomeSections
            products={featuredProducts}
            categories={shell.categories}
            deliverySummary={shell.deliverySummary}
            approvedReviews={approvedReviews}
          />
        }
      />
    </>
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
