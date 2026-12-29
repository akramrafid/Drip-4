import Link from "next/link";
import { ArrowRight, Banknote, RotateCcw, Truck } from "lucide-react";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { StorefrontDeliverySummary } from "@/lib/storefront/shell-data";

const BLOCKED_LOOKBOOK_URLS = new Set([
  "/lookbook/bredrin-hoodie-side.jpeg",
  "/lookbook/adrenaline-duo-hanger.jpeg",
  "/lookbook/chocolate-hoodie-side.jpeg",
]);

export interface HomeCategoryTile {
  id: string;
  slug: string;
  name: string;
  count: number;
  imageUrl: string | null;
  intro: string | null;
}

export interface HomeApprovedReview {
  id: string;
  authorName: string;
  productName: string;
  rating: number;
  body: string;
  verifiedPurchase: boolean;
}

export function HomeSections({
  products,
  categories,
  deliverySummary,
  approvedReviews = [],
}: {
  products: HydratedProduct[];
  categories: HomeCategoryTile[];
  deliverySummary: StorefrontDeliverySummary;
  approvedReviews?: HomeApprovedReview[];
}) {
  // Featured pieces (4-6 cards), prioritizing `featured: true`
  const featured = [
    ...products.filter((p) => p.featured),
    ...products.filter((p) => !p.featured),
  ].slice(0, 6);

  // Clean photo strip linking directly to each product
  const photoStrip: { src: string; alt: string; slug: string; name: string }[] = [];
  for (const prod of products) {
    const clean = prod.gallery.find((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src));
    if (clean) {
      photoStrip.push({
        src: clean.src,
        alt: clean.alt,
        slug: prod.slug,
        name: prod.name,
      });
    }
  }

  const dhakaFeeText =
    deliverySummary.dhakaRateMinor !== null
      ? `${formatMoneyMinor(deliverySummary.dhakaRateMinor)} (${deliverySummary.dhakaDays || "1-2 days"})`
      : null;
  const outsideFeeText =
    deliverySummary.outsideRateMinor !== null
      ? `${formatMoneyMinor(deliverySummary.outsideRateMinor)} (${deliverySummary.outsideDays || "3-5 days"})`
      : null;

  const homeFaqs = [
    {
      q: "How much is delivery across Bangladesh?",
      a: [
        dhakaFeeText ? `Inside Dhaka is ${dhakaFeeText}.` : null,
        outsideFeeText ? `Outside Dhaka is ${outsideFeeText}.` : null,
        deliverySummary.dhakaFreeOverMinor
          ? `Orders over ${formatMoneyMinor(deliverySummary.dhakaFreeOverMinor)} inside Dhaka qualify for free delivery.`
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    },
    {
      q: "Can I pay Cash on Delivery?",
      a: deliverySummary.codEnabled
        ? "Yes. Cash on delivery is available nationwide across all 64 districts. We confirm your order by call or SMS before dispatch."
        : "Online and mobile payment options are available at checkout.",
    },
    {
      q: "What if the size does not fit?",
      a: `You can request a size exchange or return within ${deliverySummary.returnWindowDays} days of delivery directly from your order link.`,
    },
    {
      q: "How do I pick the right size?",
      a: "Measure a hoodie, tee, or sweater you already like and compare with our S to XL guide on the Size Guide page before ordering.",
    },
  ];

  return (
    <div className="w-full">
      {/* 2. Trust Line (live DB rates & policy) */}
      <section
        aria-label="Store highlights"
        className="border-y border-border/70 bg-muted/25 px-4 py-4 sm:px-6 lg:px-10"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-center gap-x-8 gap-y-2.5 text-xs text-foreground/85">
          {deliverySummary.codEnabled && (
            <span className="inline-flex items-center gap-2 font-medium">
              <Banknote className="size-4 text-foreground" strokeWidth={1.6} />
              Cash on delivery nationwide
            </span>
          )}
          {dhakaFeeText && (
            <span className="inline-flex items-center gap-2">
              <Truck className="size-4 text-foreground" strokeWidth={1.6} />
              Dhaka {dhakaFeeText}
              {outsideFeeText ? ` · Outside Dhaka ${outsideFeeText}` : ""}
            </span>
          )}
          <span className="inline-flex items-center gap-2">
            <RotateCcw className="size-4 text-foreground" strokeWidth={1.6} />
            {deliverySummary.returnWindowDays}-day size exchange after delivery
          </span>
        </div>
      </section>

      {/* 3. Featured Pieces (4 to 6 cards) */}
      {featured.length > 0 && (
        <section className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
                Featured pieces
              </p>
              <h2 className="mt-1.5 text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
                Ready to ship from Dhaka
              </h2>
            </div>
            <Link
              href="/shop"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground underline underline-offset-4 hover:opacity-75"
            >
              View all pieces
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
            {featured.map((product) => {
              const hoverImg =
                product.backImage ||
                product.gallery.find((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src))?.src ||
                null;
              const inStockSizes = product.variants
                .filter((v) => v.inStock)
                .map((v) => v.size);

              return (
                <Link
                  key={product.id}
                  href={`/products/${product.slug}`}
                  className="group flex flex-col rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl bg-muted/40 p-4 transition-colors duration-200 group-hover:bg-muted/70 sm:p-6">
                    {product.frontImage && (
                      <img
                        src={product.frontImage}
                        alt={product.name}
                        className={`h-full w-auto object-contain transition-all duration-300 ${
                          hoverImg ? "group-hover:opacity-0" : "group-hover:scale-[1.03]"
                        }`}
                      />
                    )}
                    {hoverImg && (
                      <img
                        src={hoverImg}
                        alt={`${product.name} alternate view`}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-4 m-auto h-[calc(100%-2rem)] w-auto object-contain opacity-0 transition-opacity duration-300 group-hover:opacity-100 sm:inset-6 sm:h-[calc(100%-3rem)]"
                      />
                    )}
                    {product.totalStock === 0 && (
                      <span className="absolute left-3 top-3 rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                        Sold out
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-medium tracking-tight text-foreground sm:text-base">
                        {product.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {inStockSizes.length > 0 ? inStockSizes.join(" · ") : "Sold out"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="text-sm font-semibold tabular-nums text-foreground">
                        {product.priceFormatted}
                      </span>
                      {product.isOnSale && product.compareAtPriceMinor !== null && (
                        <span className="ml-1.5 text-xs tabular-nums text-muted-foreground line-through">
                          {formatMoneyMinor(product.compareAtPriceMinor)}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Three Category Tiles with Model Photos */}
      {categories.length > 0 && (
        <section className="border-t border-border/60 bg-muted/20">
          <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
            <h2 className="text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
              Shop by category
            </h2>
            <div className="mt-7 grid gap-5 sm:grid-cols-3">
              {categories.slice(0, 3).map((cat) => (
                <Link
                  key={cat.id}
                  href={`/shop/${cat.slug}`}
                  className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl border border-border/70 bg-muted/50 p-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {cat.imageUrl && (
                    <img
                      src={cat.imageUrl}
                      alt={`${cat.name} collection`}
                      className="absolute inset-0 size-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                  />
                  <div className="relative z-10 text-white">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-white/75">
                      {cat.count} {cat.count === 1 ? "piece" : "pieces"}
                    </p>
                    <h3 className="mt-1 text-xl font-medium tracking-tight">{cat.name}</h3>
                    <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-white/90 group-hover:underline">
                      Explore {cat.name}
                      <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Short Brand Story */}
      <section className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
        <div className="grid gap-8 rounded-2xl border border-border/80 bg-background p-8 sm:p-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              Dhaka streetwear
            </p>
            <h2 className="mt-2 text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
              Small drops built for how Dhaka actually dresses.
            </h2>
            <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-muted-foreground">
              DRIP 4 keeps the rack focused: boxy full-sleeve tees, heavyweight structured hoodies,
              and chunky ribbed sweaters in sizes S to XL. Every piece is photographed straight
              from the real garment and shipped nationwide with honest pricing and cash on
              delivery.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <Link
              href="/pages/about"
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              Read our story
            </Link>
            <Link
              href="/size-guide"
              className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Check size guide
            </Link>
          </div>
        </div>
      </section>

      {/* 6. Lookbook Photo Strip (each photo links to its product) */}
      {photoStrip.length > 0 && (
        <section className="border-t border-border/60 py-14">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-xl font-medium tracking-tight text-foreground sm:text-2xl">
                Worn on the street
              </h2>
              <Link
                href="/shop"
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Shop the lookbook
              </Link>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {photoStrip.slice(0, 6).map((photo) => (
                <Link
                  key={`${photo.slug}-${photo.src}`}
                  href={`/products/${photo.slug}`}
                  className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-muted/50"
                >
                  <img
                    src={photo.src}
                    alt={photo.alt}
                    className="size-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                  />
                  <span className="absolute inset-x-2 bottom-2 truncate rounded-full bg-background/85 px-2.5 py-1 text-center text-[11px] font-medium text-foreground backdrop-blur-sm">
                    {photo.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. Real Approved Reviews (shown ONLY when 3 or more exist) */}
      {approvedReviews.length >= 3 && (
        <section className="border-t border-border/60 bg-muted/20 py-14">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
            <h2 className="text-2xl font-medium tracking-tight text-foreground">
              What buyers say
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {approvedReviews.slice(0, 3).map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-2xl border border-border bg-background p-5 text-sm"
                >
                  <p className="text-xs tracking-wider text-foreground">
                    {"★".repeat(rev.rating)}
                    {"☆".repeat(5 - rev.rating)}
                  </p>
                  <p className="mt-2.5 leading-relaxed text-muted-foreground">{rev.body}</p>
                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{rev.authorName}</span>
                    <span className="text-muted-foreground">{rev.productName}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 8. Four Common Questions */}
      <section className="border-t border-border/60 py-14">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-center text-2xl font-medium tracking-tight text-foreground">
            Common questions
          </h2>
          <div className="mt-6 divide-y divide-border/80 rounded-2xl border border-border">
            {homeFaqs.map((item) => (
              <details key={item.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-foreground">
                  <span>{item.q}</span>
                  <span className="text-muted-foreground transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
          <div className="mt-6 text-center">
            <Link
              href="/pages/faq"
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:opacity-75"
            >
              See all questions and answers
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
