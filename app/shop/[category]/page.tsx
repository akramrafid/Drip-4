import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StoreShell } from "@/components/store-shell";
import { ShopClient } from "@/components/shop-client";
import { formatMoneyMinor } from "@/lib/domain/money";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { buildCategoryMetadata } from "@/lib/seo/metadata";
import { buildCategoryJsonLd } from "@/lib/seo/structured-data";
import {
  getCachedCategoryBySlug,
  getCachedMinPublishedPriceMinor,
  getCachedProductsByCategoryId,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

const PAGE_SIZE = 24;

type CategorySearchParams = {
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
  params: Promise<{ category: string }>;
  searchParams: Promise<CategorySearchParams>;
}): Promise<Metadata> {
  const [{ category: slug }, search] = await Promise.all([props.params, props.searchParams]);
  const cat = await getCachedCategoryBySlug(slug);
  if (!cat) return { title: "Collection Not Found | DRIP 4" };

  const minPriceMinor = await getCachedMinPublishedPriceMinor(cat.id);
  const page = Math.max(1, Number.parseInt(search.page || "1", 10) || 1);
  const hasFiltersOrSort = Boolean(
    search.size ||
      search.color ||
      search.sort ||
      search.q ||
      search.inStock ||
      search.minPrice ||
      search.maxPrice,
  );

  return buildCategoryMetadata({
    category: cat,
    minPriceMinor,
    previewImage: cat.imageUrl,
    page,
    hasFiltersOrSort,
  });
}

async function CategoryContent({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<CategorySearchParams>;
}) {
  const [{ category: slug }, query] = await Promise.all([params, searchParams]);
  const cat = await getCachedCategoryBySlug(slug);
  if (!cat) notFound();

  const [shell, matching] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedProductsByCategoryId(cat.id),
  ]);

  const requestedPage = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageItems = matching.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const intro =
    cat.intro ||
    cat.description ||
    `Shop ${cat.name} from DRIP 4 in sizes S to XL, with cash on delivery across Bangladesh.`;

  const defaultFaqs =
    cat.faq.length > 0
      ? cat.faq
      : [
          {
            question: `What sizes are available in ${cat.name}?`,
            answer:
              "All styles carry sizes S, M, L, and XL. Check the live size pills on each piece.",
          },
          {
            question: `How much is delivery for ${cat.name}?`,
            answer: `Inside Dhaka is ${shell.deliverySummary.dhakaRateMinor !== null ? formatMoneyMinor(shell.deliverySummary.dhakaRateMinor) : "৳80"} (${shell.deliverySummary.dhakaDays || "1-2 business days"}) and outside Dhaka is ${shell.deliverySummary.outsideRateMinor !== null ? formatMoneyMinor(shell.deliverySummary.outsideRateMinor) : "৳150"} (${shell.deliverySummary.outsideDays || "3-5 business days"}).`,
          },
          {
            question: "Can I exchange my size after delivery?",
            answer: `Yes — you have ${shell.deliverySummary.returnWindowDays} days from delivery to request a size exchange from your order link.`,
          },
        ];

  const jsonLd = buildCategoryJsonLd({
    name: cat.name,
    description: intro,
    path: currentPage > 1 ? `/shop/${cat.slug}?page=${currentPage}` : `/shop/${cat.slug}`,
    products: pageItems,
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Shop all", path: "/shop" },
      { name: cat.name, path: `/shop/${cat.slug}` },
    ],
  });

  return (
    <StoreShell
      categories={shell.categories}
      activeCategory={cat.slug}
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
        activeCategorySlug={cat.slug}
        heading={cat.name}
        intro={intro}
        buyingGuide={cat.body}
        faqs={defaultFaqs}
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={matching.length}
        basePath={`/shop/${cat.slug}`}
      />
    </StoreShell>
  );
}

export default function CategoryPage(props: {
  params: Promise<{ category: string }>;
  searchParams: Promise<CategorySearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading collection…
        </div>
      }
    >
      <CategoryContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
