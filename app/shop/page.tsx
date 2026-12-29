import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { ShopClient } from "@/components/shop-client";
import { formatMoneyMinor } from "@/lib/domain/money";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

const PAGE_SIZE = 24;

async function ShopContent({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const shell = getStorefrontShellData();

  const requestedPage = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const matching =
    params.category && params.category !== "all"
      ? shell.products.filter((p) => p.categorySlug === params.category)
      : shell.products;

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
      answer: "Yes. You can pay in cash when the rider delivers your parcel anywhere in Bangladesh.",
    },
    {
      question: "How do size exchanges work?",
      answer: `If a piece does not fit, request a size exchange within ${shell.deliverySummary.returnWindowDays} days of delivery directly from your order confirmation link.`,
    },
  ];

  return (
    <StoreShell
      products={shell.products}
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
      <ShopClient
        products={pageItems}
        categories={shell.categories}
        activeCategorySlug={null}
        heading="All Streetwear"
        intro={intro}
        buyingGuide="Every DRIP 4 garment is stocked in sizes S, M, L, and XL and ships from Dhaka. Use the size, colour, and price filters above to narrow the collection, or visit our Size Guide before choosing a relaxed boxy fit."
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
  searchParams: Promise<{ category?: string; page?: string }>;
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
