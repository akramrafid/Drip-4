import type { CSSProperties } from "react";
import Link from "next/link";
import { RotateCcw, ShieldCheck, Star, Truck } from "lucide-react";
import { ClosingConversionBand } from "@/components/closing-conversion-band";
import { HomeEditorialMotion } from "@/components/home-editorial-motion";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { StorefrontDeliverySummary } from "@/lib/storefront/shell-data";
import "@/styles/editorial-home.css";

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
  rating: number;
  body: string;
  verifiedPurchase: boolean;
  productName: string;
}

export function HomeSections({
  products,
  categories,
  deliverySummary,
  approvedReviews,
}: {
  products: HydratedProduct[];
  categories: HomeCategoryTile[];
  deliverySummary: StorefrontDeliverySummary;
  approvedReviews: HomeApprovedReview[];
}) {
  const featured = [
    ...products.filter((p) => p.featured),
    ...products.filter((p) => !p.featured),
  ].slice(0, 6);

  const dhakaFeeText =
    deliverySummary.dhakaRateMinor !== null
      ? `${formatMoneyMinor(deliverySummary.dhakaRateMinor)} (${deliverySummary.dhakaDays || "1-2 business days"})`
      : null;
  const outsideFeeText =
    deliverySummary.outsideRateMinor !== null
      ? `${formatMoneyMinor(deliverySummary.outsideRateMinor)} (${deliverySummary.outsideDays || "3-5 business days"})`
      : null;

  const faqs = [
    {
      q: "How much is delivery and how long does it take?",
      a: [
        dhakaFeeText ? `Inside Dhaka is ${dhakaFeeText}.` : null,
        outsideFeeText ? `Outside Dhaka is ${outsideFeeText}.` : null,
        deliverySummary.dhakaFreeOverMinor
          ? `Orders over ${formatMoneyMinor(deliverySummary.dhakaFreeOverMinor)} ship free inside Dhaka.`
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    },
    {
      q: "Can I pay Cash on Delivery?",
      a: deliverySummary.codEnabled
        ? "Yes. Cash on Delivery is available across all 64 districts in Bangladesh. Every new COD order is briefly confirmed by phone or SMS code before packing."
        : "Available payment methods are shown directly at checkout.",
    },
    {
      q: "What if the size does not fit?",
      a: `You can request a size exchange within ${deliverySummary.returnWindowDays} days of delivery directly from your private order link, as long as the piece is unworn with tags attached.`,
    },
    {
      q: "How do DRIP 4 sizes run?",
      a: "Every hoodie, full sleeve, and sweater comes in S, M, L, and XL with a relaxed, boxy streetwear silhouette. Take your usual size for the intended drape, or check our Size Guide to measure a garment you already wear.",
    },
    {
      q: "How do I track or cancel an order?",
      a: "Open your private confirmation link or use the Track Order page with your order number and phone number. Before packing begins, you can cancel in one tap directly from your order page.",
    },
  ];

  // Primary lookbook photo per product (falling back cleanly to frontImage)
  const lookCards = featured.map((p) => {
    const cleanModel = p.gallery.find((g) => !BLOCKED_LOOKBOOK_URLS.has(g.src));
    const inStockSizes = p.variants.filter((v) => v.inStock).map((v) => v.size);
    return {
      product: p,
      photoSrc: cleanModel?.src || p.frontImage || "/lookbook/chocolate-hoodie-back.jpeg",
      photoAlt: cleanModel?.alt || p.name,
      sizesLabel: inStockSizes.length > 0 ? inStockSizes.join(" · ") : "Sold out",
    };
  });

  const craftPhoto =
    lookCards.find((c) => c.product.slug === "chocolate-hoodie")?.photoSrc ||
    lookCards[0]?.photoSrc ||
    "/lookbook/chocolate-hoodie-back.jpeg";

  return (
    <div className="drip4-editorial">
      <HomeEditorialMotion />

      {/* Quiet Trust Strip connecting the 3D Rail Hero into the Editorial Sections */}
      <section aria-label="Store highlights" className="border-b border-dashed border-[var(--ed-rule)]">
        <div
          className="mx-auto grid max-w-[1440px] grid-cols-1 gap-4 px-4 py-5 sm:grid-cols-3 sm:px-6 lg:px-12"
          data-8b-items=":scope > div"
        >
          <div className="flex items-center gap-3 text-xs" data-8b-motion="rise">
            <ShieldCheck className="size-4 shrink-0 text-[var(--ed-ink)]" strokeWidth={1.6} />
            <span className="font-medium text-[var(--ed-ink)]">
              {deliverySummary.codEnabled
                ? "Cash on delivery across all 64 districts"
                : "Verified checkout across Bangladesh"}
            </span>
          </div>
          {dhakaFeeText && (
            <div className="flex items-center gap-3 text-xs" data-8b-motion="rise">
              <Truck className="size-4 shrink-0 text-[var(--ed-ink)]" strokeWidth={1.6} />
              <span className="font-medium text-[var(--ed-ink)]">
                Dhaka {dhakaFeeText}
                {outsideFeeText ? ` · Outside ${outsideFeeText}` : ""}
              </span>
            </div>
          )}
          <div className="flex items-center gap-3 text-xs" data-8b-motion="rise">
            <RotateCcw className="size-4 shrink-0 text-[var(--ed-ink)]" strokeWidth={1.6} />
            <span className="font-medium text-[var(--ed-ink)]">
              {deliverySummary.returnWindowDays}-day size exchange after delivery
            </span>
          </div>
        </div>
      </section>

      {/* 1. LOOKBOOK RAIL (Pinned horizontal scroll scene with real DRIP 4 pieces) */}
      {lookCards.length > 0 && (
        <section id="lookbook" data-8b-section="lookbook" aria-label="DRIP 4 Lookbook">
          <div className="look-pin-room">
            <div className="look__pin">
              <div className="look__track" data-8b-items=":scope > .look__card">
                <div className="look__intro">
                  <p className="ed-kicker">Sylhet Drop · Live Inventory</p>
                  <h2
                    className="ed-display"
                    data-8b-motion="slab"
                    data-8b-items=":scope > .ln"
                  >
                    <span className="ln">Current drop</span>
                    <span className="ln">on the</span>
                    <span className="ln">rack now</span>
                  </h2>
                  <p className="ed-body">
                    Boxy full sleeves, heavyweight fleece hoodies, and chunky ribbed sweaters —
                    photographed straight from the real pieces in Sylhet.
                  </p>
                  <div className="pt-1">
                    <Link href="/shop" className="ed-btn-dark">
                      <span>Shop all pieces</span>
                    </Link>
                  </div>
                </div>

                {lookCards.map(({ product, photoSrc, photoAlt, sizesLabel }) => (
                  <Link
                    key={product.id}
                    href={`/products/${product.slug}`}
                    className="look__card group"
                  >
                    <figure className="look__photo ed-frame">
                      <img
                        src={photoSrc}
                        alt={photoAlt}
                        loading="lazy"
                        className="transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </figure>
                    <h3 className="look__name">{product.name}</h3>
                    <ul className="look__items ed-meta">
                      <li>
                        <span>{product.categoryLabel}</span>
                        <span className="tabular-nums">{product.priceFormatted}</span>
                      </li>
                      <li>
                        <span>Sizes</span>
                        <span>{sizesLabel}</span>
                      </li>
                      {product.details[0] && (
                        <li>
                          <span>Detail</span>
                          <span>{product.details[0]}</span>
                        </li>
                      )}
                    </ul>
                  </Link>
                ))}
              </div>
            </div>
            <div className="look-pin-room-space" aria-hidden="true" />
          </div>
        </section>
      )}

      {/* 2. STUDIO QUALITY & LIVE SPEC LOG (STRADE WearTest architecture) */}
      <section id="wear-test" data-8b-section="wear-test" aria-label="Studio catalog log">
        <div className="wt__head">
          <p className="ed-kicker">Sylhet Studio Ledger</p>
          <h2 className="ed-display" data-8b-motion="slab" data-8b-items=":scope > .ln">
            <span className="ln">Checked in Sylhet</span>
            <span className="ln">before it ships</span>
          </h2>
          <p className="ed-body">
            Every batch is inspected piece by piece before packing. No fake discounts, no stock
            guesses — every size and price below reflects our live shelf right now.
          </p>
        </div>

        <figure className="wt__photo ed-frame" data-8b-motion="open">
          <img
            src={craftPhoto}
            alt="DRIP 4 garment detail photographed in studio"
            loading="lazy"
          />
        </figure>

        <table className="wt__log ed-meta">
          <caption className="sr-only">Live DRIP 4 catalog specification table</caption>
          <thead>
            <tr>
              <th className="ed-kicker" scope="col">
                Piece
              </th>
              <th className="ed-kicker" scope="col">
                Price
              </th>
              <th className="ed-kicker" scope="col">
                Key detail
              </th>
              <th className="ed-kicker" scope="col">
                Stock
              </th>
            </tr>
          </thead>
          <tbody data-8b-items=":scope > tr">
            {featured.map((product) => (
              <tr key={product.id} data-8b-motion="rise">
                <td>
                  <Link href={`/products/${product.slug}`}>{product.name}</Link>
                  <span>{product.categoryLabel}</span>
                </td>
                <td className="tabular-nums">{product.priceFormatted}</td>
                <td>{product.details.slice(0, 2).join(" · ") || "Sizes S to XL"}</td>
                <td>
                  {product.totalStock > 0 ? (
                    <span className="ed-badge">In stock</span>
                  ) : (
                    <span className="text-xs text-[var(--ed-secondary)]">Sold out</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* 3. HOW ORDERING & EXCHANGES WORK (STRADE Repair 3-card fan-out scene) */}
      <section id="repair" data-8b-section="repair" aria-label="Ordering and size exchange promise">
        <div className="rep__head">
          <h2 className="ed-display" data-8b-motion="slab" data-8b-items=":scope > .ln">
            <span className="ln">Simple</span>
            <span className="ln">start to fit</span>
          </h2>
          <div>
            <p className="ed-body">
              Order as a guest with just your phone number, pay Cash on Delivery anywhere in
              Bangladesh, and swap sizes cleanly within {deliverySummary.returnWindowDays} days if
              the fit is off.
            </p>
            <Link href="/shop" className="ed-btn">
              <span>Explore the collection</span>
            </Link>
          </div>
        </div>

        <ol className="rep__cards" data-8b-items=":scope > li">
          <li className="rep__card" style={{ "--repair-rot": "-6deg" } as CSSProperties}>
            <figure className="ed-frame">
              <img
                src="/lookbook/black-full-sleeve-front.jpeg"
                alt="Black Adrenaline full sleeve relaxed boxy fit"
                loading="lazy"
              />
            </figure>
            <h3 className="rep__step">1. Pick your fit</h3>
            <p className="ed-meta">
              Inspect front, back, and lookbook photos in S to XL, or compare against a piece you
              own in our{" "}
              <Link href="/size-guide" className="underline underline-offset-4">
                Size Guide
              </Link>
              .
            </p>
          </li>

          <li className="rep__card" style={{ "--repair-rot": "3deg" } as CSSProperties}>
            <figure className="ed-frame">
              <img
                src="/lookbook/chocolate-hoodie-front-light.jpeg"
                alt="Chocolate hoodie heavyweight fleece close-up"
                loading="lazy"
              />
            </figure>
            <h3 className="rep__step">2. Pay on delivery</h3>
            <p className="ed-meta">
              No account needed. Confirm briefly by call or SMS code and pay the rider in cash when
              your parcel arrives.
            </p>
          </li>

          <li className="rep__card" style={{ "--repair-rot": "7deg" } as CSSProperties}>
            <figure className="ed-frame">
              <img
                src="/lookbook/knit-sweaters-duo.jpeg"
                alt="DRIP 4 Cobalt Blue and Butter Yellow pullover sweaters"
                loading="lazy"
              />
            </figure>
            <h3 className="rep__step">3. Easy exchange</h3>
            <p className="ed-meta">
              Need another size? Request a replacement in one step from your private order link
              within {deliverySummary.returnWindowDays} days of delivery.
            </p>
          </li>
        </ol>
      </section>

      {/* 4. ALTERNATING CATEGORY SHOWCASES (STRADE Stores architecture) */}
      {categories.length > 0 && (
        <section id="stores" data-8b-section="stores" aria-label="Shop by category">
          <h2 className="ed-display" data-8b-motion="slab" data-8b-items=":scope > .ln">
            <span className="ln">Every rack,</span>
            <span className="ln">one Sylhet studio</span>
          </h2>

          <div className="st__list" data-8b-items=":scope > article">
            {categories.slice(0, 3).map((cat) => {
              const catProducts = products.filter((p) => p.categorySlug === cat.slug);
              const minPriceMinor =
                catProducts.length > 0
                  ? Math.min(...catProducts.map((p) => p.effectivePriceMinor))
                  : null;
              const fallbackImg =
                cat.imageUrl ||
                catProducts[0]?.frontImage ||
                "/lookbook/chocolate-hoodie-back.jpeg";

              return (
                <article key={cat.id} className="st__store">
                  <figure className="st__photo ed-frame" data-8b-motion="open">
                    <img src={fallbackImg} alt={`${cat.name} collection from DRIP 4`} loading="lazy" />
                  </figure>
                  <div className="st__info" data-8b-motion="rise">
                    <h3 className="st__name">
                      <span>{cat.name}</span>
                      <span className="ed-badge" data-8b-motion="pop">
                        {cat.count} {cat.count === 1 ? "piece" : "pieces"}
                      </span>
                    </h3>
                    <p className="ed-body">
                      {cat.intro ||
                        `Explore ${cat.name.toLowerCase()} designed in Sylhet in sizes S to XL, ready for nationwide Cash on Delivery.`}
                    </p>
                    <table className="st__hours ed-meta">
                      <caption className="sr-only">{cat.name} quick details</caption>
                      <tbody>
                        {minPriceMinor !== null && (
                          <tr>
                            <th scope="row">Starting from</th>
                            <td className="tabular-nums">{formatMoneyMinor(minPriceMinor)}</td>
                          </tr>
                        )}
                        <tr>
                          <th scope="row">Sizes</th>
                          <td>S · M · L · XL</td>
                        </tr>
                        <tr>
                          <th scope="row">Delivery</th>
                          <td>Cash on delivery nationwide</td>
                        </tr>
                      </tbody>
                    </table>
                    <Link href={`/shop/${cat.slug}`} className="ed-link">
                      <span className="ed-link__label">Explore {cat.name}</span>
                      <span className="ed-link__arrow" aria-hidden="true">
                        ↗
                      </span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. SYLHET DROP DARK PANEL WITH SLIDING LANES (STRADE Club architecture) */}
      <section id="club" data-8b-section="club" aria-label="Sylhet studio dispatch highlights">
        <div className="club__panel">
          <div className="club__head">
            <h2 className="ed-display" data-8b-motion="slab" data-8b-items=":scope > .ln">
              <span className="ln">Sylhet to</span>
              <span className="ln">every street</span>
            </h2>
            <p className="ed-body">
              Built in Sylhet with focused small-batch drops. Every garment is stocked locally,
              confirmed cleanly before dispatch, and delivered across all 64 districts of
              Bangladesh.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/shop" className="ed-btn">
                <span>Shop the drop</span>
              </Link>
              <Link href="/pages/about" className="ed-btn-outline">
                <span>Read our story</span>
              </Link>
            </div>
          </div>

          <figure className="club__photo ed-frame">
            <img
              src="/lookbook/bredrin-hoodie-front.jpeg"
              alt="Bredrin Black Hoodie with red shoulder panels from DRIP 4"
              loading="lazy"
            />
          </figure>

          <ol className="club__lanes" data-8b-items=":scope > li">
            <li className="club__lane" style={{ "--club-share": "0.85" } as CSSProperties}>
              <p className="club__run">
                <span className="club__pace">64 Districts</span>
                <span>Nationwide delivery</span>
                <span className="club__group">Cash on Delivery</span>
              </p>
            </li>
            <li className="club__lane" style={{ "--club-share": "0.55" } as CSSProperties}>
              <p className="club__run">
                <span className="club__pace">S · M · L · XL</span>
                <span>Boxy silhouettes</span>
                <span className="club__group">Checked in Sylhet</span>
              </p>
            </li>
            <li className="club__lane" style={{ "--club-share": "0.3" } as CSSProperties}>
              <p className="club__run">
                <span className="club__pace">{deliverySummary.returnWindowDays} Days</span>
                <span>Easy size exchange</span>
                <span className="club__group">Unworn with tags</span>
              </p>
            </li>
          </ol>
        </div>
      </section>

      {/* Real Approved Reviews — strictly shown ONLY when 3 or more real reviews are approved */}
      {approvedReviews.length >= 3 && (
        <section className="mx-auto max-w-[1440px] px-4 pt-16 sm:px-6 lg:px-12">
          <div className="border-t border-dashed border-[var(--ed-rule)] pt-12">
            <p className="ed-kicker">Verified Buyers</p>
            <h2 className="ed-display mt-2">What buyers say</h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {approvedReviews.slice(0, 6).map((rev) => (
                <article
                  key={rev.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--ed-rule)] bg-[var(--ed-surface)] p-5"
                >
                  <div>
                    <div
                      className="flex items-center gap-0.5 text-[var(--ed-ink)]"
                      aria-label={`${rev.rating} out of 5 stars`}
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`size-3.5 ${
                            i < rev.rating
                              ? "fill-[var(--ed-ink)] text-[var(--ed-ink)]"
                              : "text-[var(--ed-rule)]"
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--ed-ink)]">
                      &ldquo;{rev.body}&rdquo;
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-dashed border-[var(--ed-rule)] pt-3 text-xs text-[var(--ed-secondary)]">
                    <span className="font-medium text-[var(--ed-ink)]">{rev.authorName}</span>
                    <span>
                      {rev.productName}
                      {rev.verifiedPurchase ? " · Verified buyer" : ""}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. FAQ ACCORDION (STRADE Faq architecture with rotating + pill) */}
      <section id="faq" data-8b-section="faq" aria-label="Common questions">
        <h2 className="ed-display" data-8b-motion="slab" data-8b-items=":scope > .ln">
          <span className="ln">Before</span>
          <span className="ln">you ask</span>
        </h2>
        <div className="faq__list" data-8b-items=":scope > details">
          {faqs.map((item) => (
            <details key={item.q} data-8b-motion="rise">
              <summary>{item.q}</summary>
              <p className="ed-body">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* 7. ANIMATED QUICK-CLAIM CONVERSION CLOSER (Interactive piece picker + live AOV progress + 1-click COD checkout) */}
      {featured.length > 0 && (
        <ClosingConversionBand products={featured} deliverySummary={deliverySummary} />
      )}
    </div>
  );
}
