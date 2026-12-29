import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { StoreShell } from "@/components/store-shell";
import { ShopClient } from "@/components/shop-client";
import { getVisibleCategoryBySlug } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

const PAGE_SIZE = 24;

export async function generateMetadata(props: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: slug } = await props.params;
  const cat = getVisibleCategoryBySlug(slug);
  if (!cat) return { title: "Collection Not Found | DRIP 4" };
  return {
    title: cat.seoTitle || `${cat.name} in Bangladesh | DRIP 4`,
    description: cat.seoDescription || cat.intro || cat.description || undefined,
  };
}

async function CategoryContent({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  await connection();
  const { category: slug } = await params;
  const query = await searchParams;
  const cat = getVisibleCategoryBySlug(slug);
  if (!cat) notFound();

  const shell = getStorefrontShellData();
  const matching = shell.products.filter((p) => p.categorySlug === cat.slug);
  const requestedPage = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageItems = matching.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const defaultFaqs =
    cat.faq.length > 0
      ? cat.faq
      : [
          {
            question: `What sizes are available in ${cat.name}?`,
            answer: "All styles carry sizes S, M, L, and XL. Check the live size pills on each piece.",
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

  return (
    <StoreShell
      products={shell.products}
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
      <ShopClient
        products={pageItems}
        categories={shell.categories}
        activeCategorySlug={cat.slug}
        heading={cat.name}
        intro={
          cat.intro ||
          cat.description ||
          `Shop ${cat.name} from DRIP 4 in sizes S to XL, with cash on delivery across Bangladesh.`
        }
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
  searchParams: Promise<{ page?: string }>;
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
