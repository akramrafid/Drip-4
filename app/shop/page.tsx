import type { Metadata } from "next";
import { Suspense } from "react";
import { StoreShell } from "@/components/store-shell";
import { ShopClient } from "@/components/shop-client";
import { formatMoneyMinor } from "@/lib/domain/money";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import {
  DEFAULT_OG_IMAGE,
  formatTitleObject,
  toAbsoluteMediaUrl,
} from "@/lib/seo/metadata";
import { buildCategoryJsonLd } from "@/lib/seo/structured-data";
import {
  getCachedMinPublishedPriceMinor,
  getCachedPublishedProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

const PAGE_SIZE = 24;

type ShopSearchParams = {
  category?: string;
  page?: string;
  size?: string;
  color?: string;
  sort?: string;
  q?: string;
  inStock?: string;
  minPrice?: string;
  maxPrice?: string;
};

export async function generateMetadata(props: {
  searchParams: Promise<ShopSearchParams>;
}): Promise<Metadata> {
  const params = await props.searchParams;
  const minPriceMinor = await getCachedMinPublishedPriceMinor();
  const minPrice = minPriceMinor !== null ? formatMoneyMinor(minPriceMinor) : "৳999";
  const page = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const hasFiltersOrSort = Boolean(
    params.size ||
      params.color ||
      params.sort ||
      params.q ||
      params.inStock ||
      params.minPrice ||
      params.maxPrice,
  );

  const titleText =
    page > 1 && !hasFiltersOrSort
      ? `Shop All Streetwear in Bangladesh — Page ${page} | DRIP 4`
      : "Shop All Streetwear in Bangladesh | DRIP 4";
  const description = `See every DRIP 4 piece: hoodies, full sleeves and knit sweaters. Prices from ${minPrice}. Cash on delivery across Bangladesh.`;
  const canonicalPath = page > 1 && !hasFiltersOrSort ? `/shop?page=${page}` : "/shop";

  return {
    title: formatTitleObject(titleText),
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title: titleText,
      description,
      url: canonicalPath,
      type: "website",
      images: [{ url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE) }],
    },
  };
}

async function ShopContent({
  searchParams,
}: {
  searchParams: Promise<ShopSearchParams>;
}) {
  const [params, shell, allProducts] = await Promise.all([
    searchParams,
    getCachedStorefrontShellData(),
    getCachedPublishedProducts(),
  ]);

  const requestedPage = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const matching =
    params.category && params.category !== "all"
      ? allProducts.filter((p) => p.categorySlug === params.category)
      : allProducts;

  const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageItems = matching.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const minPriceMinor =
    matching.length > 0 ? Math.min(...matching.map((p) => p.effectivePriceMinor)) : null;

  const intro = minPriceMinor
    ? `See every DRIP 4 piece: hoodies, full sleeves and knit sweaters from ${formatMoneyMinor(minPriceMinor)}. Sizes S to XL, with cash on delivery across Bangladesh.`
    : "See every DRIP 4 piece: hoodies, full sleeves and knit sweaters in sizes S to XL, with cash on delivery across Bangladesh.";

  const faqs = [
    {
      question: "How does delivery work across Bangladesh?",
      answer: `Inside Dhaka delivery is ${shell.deliverySummary.dhakaRateMinor !== null ? formatMoneyMinor(shell.deliverySummary.dhakaRateMinor) : "৳80"} (${shell.deliverySummary.dhakaDays || "1-2 business days"}) and outside Dhaka is ${shell.deliverySummary.outsideRateMinor !== null ? formatMoneyMinor(shell.deliverySummary.outsideRateMinor) : "৳150"} (${shell.deliverySummary.outsideDays || "3-5 business days"}).`,
    },
    {
      question: "Can I pay Cash on Delivery?",
      answer:
        "Yes. You can pay in cash when the rider delivers your parcel anywhere in Bangladesh.",
    },
    {
      question: "How do size exchanges work?",
      answer: `If a piece does not fit, request a size exchange within ${shell.deliverySummary.returnWindowDays} days of delivery directly from your order confirmation link.`,
    },
  ];

  const jsonLd = buildCategoryJsonLd({
    name: "All Streetwear",
    description: intro,
    path: currentPage > 1 ? `/shop?page=${currentPage}` : "/shop",
    products: pageItems,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Shop all", path: "/shop" },
    ],
  });

  return (
    <StoreShell
      categories={shell.categories}
      activeCategory="shop-all"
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
      <ShopClient
        products={pageItems}
        categories={shell.categories}
        activeCategorySlug={null}
        heading="All Streetwear"
        intro={intro}
        buyingGuide="Every DRIP 4 garment is stocked in sizes S, M, L, and XL and ships from Sylhet. Use the size, colour, and price filters above to narrow the collection, or visit our Size Guide before choosing a relaxed boxy fit."
        faqs={faqs}
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={matching.length}
        basePath="/shop"
      />
    </StoreShell>
  );
}

export default function ShopPage(props: {
  searchParams: Promise<ShopSearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading collection…
        </div>
      }
    >
      <ShopContent searchParams={props.searchParams} />
    </Suspense>
  );
}
