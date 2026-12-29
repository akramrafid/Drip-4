import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StoreShell } from "@/components/store-shell";
import { DEFAULT_OG_IMAGE, formatTitleObject, toAbsoluteMediaUrl } from "@/lib/seo/metadata";
import {
  getCachedSizeCharts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

const SIZE_GUIDE_TITLE = "Size Guide for Hoodies, Tees & Sweaters | DRIP 4";
const SIZE_GUIDE_DESC =
  "Find your DRIP 4 size. Measure a hoodie or tee you already own and compare it with our S, M, L and XL charts.";

export const metadata: Metadata = {
  title: formatTitleObject(SIZE_GUIDE_TITLE),
  description: SIZE_GUIDE_DESC,
  alternates: { canonical: "/size-guide" },
  openGraph: {
    title: SIZE_GUIDE_TITLE,
    description: SIZE_GUIDE_DESC,
    url: "/size-guide",
    type: "website",
    images: [{ url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE) }],
  },
};

interface SizeRow {
  size: string;
  chestIn?: string;
  lengthIn?: string;
  chestCm?: string;
  lengthCm?: string;
}

async function SizeGuideContent() {
  const [shell, charts] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedSizeCharts(),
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
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-foreground">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="font-medium text-foreground">Size guide</li>
          </ol>
        </nav>

        <h1 className="mt-4 text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
          Size Guide
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Every DRIP 4 hoodie, full sleeve, and knit sweater is made in sizes S, M, L, and XL.
          The easiest way to get the right fit is to measure a garment you already love wearing.
        </p>

        <section className="mt-8 space-y-3 rounded-2xl border border-border bg-muted/20 p-6">
          <h2 className="text-lg font-medium tracking-tight text-foreground">
            How to measure a piece you already own
          </h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
            <li>
              <strong className="text-foreground">Lay it flat:</strong> Place your favourite hoodie,
              full-sleeve tee, or sweater flat on a bed or table and smooth out folds.
            </li>
            <li>
              <strong className="text-foreground">Chest (width):</strong> Measure straight across
              from armpit seam to armpit seam (multiply by 2 for full chest circumference).
            </li>
            <li>
              <strong className="text-foreground">Length:</strong> Measure straight down from the
              highest point of the shoulder next to the collar to the bottom hem.
            </li>
            <li>
              <strong className="text-foreground">Sleeve:</strong> Measure from the shoulder seam
              (or collar edge on raglan knit sweaters) down to the end of the cuff.
            </li>
          </ol>
        </section>

        {charts.length > 0 ? (
          <section className="mt-8 space-y-6">
            {charts.map((chart) => {
              let rows: SizeRow[] = [];
              try {
                const parsed = JSON.parse(chart.rowsJson);
                if (Array.isArray(parsed)) rows = parsed;
              } catch {
                rows = [];
              }
              return (
                <div key={chart.id} className="space-y-3">
                  <h2 className="text-lg font-medium text-foreground">{chart.name}</h2>
                  {chart.unitNote && (
                    <p className="text-xs text-muted-foreground">{chart.unitNote}</p>
                  )}
                  <div className="overflow-x-auto rounded-2xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3 font-medium">Size</th>
                          <th className="px-4 py-3 font-medium">Chest (in / cm)</th>
                          <th className="px-4 py-3 font-medium">Length (in / cm)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {rows.map((r) => (
                          <tr key={r.size}>
                            <td className="px-4 py-3 font-medium text-foreground">{r.size}</td>
                            <td className="px-4 py-3 tabular-nums text-muted-foreground">
                              {[r.chestIn ? `${r.chestIn}"` : null, r.chestCm ? `${r.chestCm} cm` : null]
                                .filter(Boolean)
                                .join(" / ")}
                            </td>
                            <td className="px-4 py-3 tabular-nums text-muted-foreground">
                              {[r.lengthIn ? `${r.lengthIn}"` : null, r.lengthCm ? `${r.lengthCm} cm` : null]
                                .filter(Boolean)
                                .join(" / ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </section>
        ) : (
          <section className="mt-8 rounded-2xl border border-border p-6 text-sm text-muted-foreground">
            <h2 className="text-base font-medium text-foreground">Exact garment measurements</h2>
            <p className="mt-2 leading-relaxed">
              Our updated studio measurement tables (in inches and cm) are being finalized for each
              drop. In the meantime, all full sleeves and the Chocolate Hoodie are cut in a relaxed
              boxy fit (sizes S, M, L, XL), and if your piece does not fit you can exchange sizes
              within {shell.deliverySummary.returnWindowDays} days of delivery.
            </p>
            {(shell.contact.whatsapp || shell.contact.phone || shell.contact.email) && (
              <p className="mt-3 text-xs text-foreground">
                Not sure between two sizes?{" "}
                {shell.contact.whatsapp ? (
                  <a
                    href={`https://wa.me/${shell.contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent("Hi DRIP 4, can you help me pick a size?")}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline"
                  >
                    Message us on WhatsApp
                  </a>
                ) : shell.contact.phone ? (
                  <a href={`tel:${shell.contact.phone}`} className="underline">
                    Call {shell.contact.phone}
                  </a>
                ) : (
                  <a href={`mailto:${shell.contact.email}`} className="underline">
                    Email {shell.contact.email}
                  </a>
                )}
                .
              </p>
            )}
          </section>
        )}

        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/shop/hoodies"
            className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
          >
            Shop Hoodies
          </Link>
          <Link
            href="/shop/full-sleeves"
            className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Shop Full Sleeves
          </Link>
          <Link
            href="/shop/knitwear"
            className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Shop Knitwear
          </Link>
        </div>
      </article>
    </StoreShell>
  );
}

export default function SizeGuidePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading size guide…
        </div>
      }
    >
      <SizeGuideContent />
    </Suspense>
  );
}
