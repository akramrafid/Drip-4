import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StoreShell } from "@/components/store-shell";
import {
  getCachedFeaturedProducts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export const metadata: Metadata = {
  title: "Page Not Found",
  description: "The page you are looking for could not be found.",
  robots: { index: false, follow: false },
};

async function NotFoundContent() {
  const [shell, featured] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedFeaturedProducts(4),
  ]);

  return (
    <StoreShell
      categories={shell.categories}
      announcementBar={shell.settings.announcement_bar}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      storeName={shell.settings.store_name}
      footerPages={shell.footerPages}
      themePreset={shell.settings.theme_preset}
    >
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-xl text-center">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-muted-foreground">
            404 · Page not found
          </p>
          <h1 className="mt-3 text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            We couldn&apos;t find that page.
          </h1>
          <p className="mt-2.5 text-sm text-muted-foreground">
            The link may be outdated or the piece may have moved. Browse a category below or head
            back to the rail.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/shop"
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
            >
              Shop all pieces
            </Link>
            {shell.categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`/shop/${cat.slug}`}
                className="rounded-full border border-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </div>

        {featured.length > 0 && (
          <section className="mt-14 border-t border-border/70 pt-10">
            <h2 className="text-center text-base font-medium text-foreground">Featured pieces</h2>
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
              {featured.map((product) => (
                <Link
                  key={product.id}
                  href={`/products/${product.slug}`}
                  className="group flex flex-col rounded-2xl border border-border/70 p-3 hover:border-foreground/40"
                >
                  <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-muted/40 p-3">
                    {product.frontImage && (
                      <img
                        src={product.frontImage}
                        alt={product.name}
                        className="h-full w-auto object-contain transition-transform group-hover:scale-[1.03]"
                      />
                    )}
                  </div>
                  <p className="mt-3 truncate text-xs font-medium text-foreground sm:text-sm">
                    {product.name}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                    {product.priceFormatted}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </StoreShell>
  );
}

export default function NotFoundPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh flex-col items-center justify-center px-4 text-center">
          <h1 className="text-2xl font-medium">Page not found</h1>
          <Link href="/" className="mt-4 rounded-full bg-foreground px-5 py-2 text-sm text-background">
            Go home
          </Link>
        </div>
      }
    >
      <NotFoundContent />
    </Suspense>
  );
}
