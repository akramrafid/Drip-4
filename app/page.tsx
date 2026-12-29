import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products as productsTable, reviews } from "@/db/schema";
import { HomeSections, type HomeApprovedReview } from "@/components/home-sections";
import ClothingRailHeroDemo from "@/components/product-rail-gallery-demo";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

async function DynamicStorefront() {
  await connection();
  const shell = getStorefrontShellData();

  // Fetch approved reviews for Layout 2 #7 (only shown when >= 3 exist)
  const db = getDb();
  const rawReviews = db
    .select({
      id: reviews.id,
      authorName: reviews.authorName,
      rating: reviews.rating,
      body: reviews.body,
      verifiedPurchase: reviews.verifiedPurchase,
      productName: productsTable.name,
    })
    .from(reviews)
    .innerJoin(productsTable, eq(reviews.productId, productsTable.id))
    .where(eq(reviews.status, "approved"))
    .orderBy(desc(reviews.createdAt))
    .limit(6)
    .all();

  const approvedReviews: HomeApprovedReview[] = rawReviews;

  return (
    <ClothingRailHeroDemo
      initialProducts={shell.products}
      categories={shell.categories}
      settings={shell.settings}
      footerPages={shell.footerPages}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      belowRailContent={
        <HomeSections
          products={shell.products}
          categories={shell.categories}
          deliverySummary={shell.deliverySummary}
          approvedReviews={approvedReviews}
        />
      }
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
