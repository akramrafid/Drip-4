import Link from "next/link";
import { Drip4Logo } from "@/components/drip4-mark";
import type { HeaderCategory } from "@/components/site-header";
import type { StorefrontContactInfo } from "@/lib/storefront/shell-data";

export interface FooterPageLink {
  id: string;
  slug: string;
  title: string;
}

const STANDARD_SLUGS = new Set([
  "about",
  "shipping-returns",
  "faq",
  "contact",
  "privacy-policy",
  "terms",
]);

export function SiteFooter({
  storeName = "DRIP 4",
  categories = [],
  footerPages = [],
  contact,
  enabledPaymentNames = [],
}: {
  storeName?: string;
  categories?: HeaderCategory[];
  footerPages?: FooterPageLink[];
  contact?: StorefrontContactInfo;
  enabledPaymentNames?: string[];
}) {
  const extraPages = footerPages.filter((p) => !STANDARD_SLUGS.has(p.slug));
  const hasSocial = Boolean(
    contact?.social.facebook ||
      contact?.social.instagram ||
      contact?.social.tiktok ||
      contact?.social.youtube,
  );
  const hasContactDetails = Boolean(
    contact?.phone ||
      contact?.whatsapp ||
      contact?.email ||
      contact?.hours ||
      contact?.address ||
      hasSocial,
  );

  return (
    <footer className="border-t border-border/70 bg-background text-xs text-muted-foreground">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {/* Group 1: Shop */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
              Shop
            </p>
            <ul className="space-y-2">
              <li>
                <Link href="/shop" className="transition-colors hover:text-foreground">
                  Shop all
                </Link>
              </li>
              {categories.map((cat) => (
                <li key={cat.slug}>
                  <Link
                    href={`/shop/${cat.slug}`}
                    className="transition-colors hover:text-foreground"
                  >
                    {cat.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Group 2: Help */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
              Help
            </p>
            <ul className="space-y-2">
              <li>
                <Link href="/orders/track" className="transition-colors hover:text-foreground">
                  Track order
                </Link>
              </li>
              <li>
                <Link
                  href="/pages/shipping-returns"
                  className="transition-colors hover:text-foreground"
                >
                  Delivery and returns
                </Link>
              </li>
              <li>
                <Link href="/size-guide" className="transition-colors hover:text-foreground">
                  Size guide
                </Link>
              </li>
              <li>
                <Link href="/pages/faq" className="transition-colors hover:text-foreground">
                  FAQ
                </Link>
              </li>
              <li>
                <Link href="/pages/contact" className="transition-colors hover:text-foreground">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          {/* Group 3: About */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
              About
            </p>
            <ul className="space-y-2">
              <li>
                <Link href="/" className="transition-colors hover:text-foreground">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/pages/about" className="transition-colors hover:text-foreground">
                  Our story
                </Link>
              </li>
              <li>
                <Link href="/blog" className="transition-colors hover:text-foreground">
                  Journal
                </Link>
              </li>
              <li>
                <Link href="/pages/privacy-policy" className="transition-colors hover:text-foreground">
                  Privacy policy
                </Link>
              </li>
              <li>
                <Link href="/pages/terms" className="transition-colors hover:text-foreground">
                  Terms
                </Link>
              </li>
              <li>
                <Link href="/account" className="transition-colors hover:text-foreground">
                  Account
                </Link>
              </li>
              {extraPages.map((pg) => (
                <li key={pg.id}>
                  <Link
                    href={`/pages/${pg.slug}`}
                    className="transition-colors hover:text-foreground"
                  >
                    {pg.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Group 4: Contact (strictly hides missing client facts) */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
              Contact
            </p>
            {hasContactDetails ? (
              <ul className="space-y-2">
                {contact?.phone && (
                  <li>
                    <a
                      href={`tel:${contact.phone}`}
                      className="transition-colors hover:text-foreground"
                    >
                      Phone: {contact.phone}
                    </a>
                  </li>
                )}
                {contact?.whatsapp && (
                  <li>
                    <a
                      href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="transition-colors hover:text-foreground"
                    >
                      WhatsApp support
                    </a>
                  </li>
                )}
                {contact?.email && (
                  <li>
                    <a
                      href={`mailto:${contact.email}`}
                      className="transition-colors hover:text-foreground"
                    >
                      {contact.email}
                    </a>
                  </li>
                )}
                {contact?.hours && <li>{contact.hours}</li>}
                {contact?.address && <li>{contact.address}</li>}
                {hasSocial && (
                  <li className="flex flex-wrap gap-3 pt-1">
                    {contact?.social.instagram && (
                      <a
                        href={contact.social.instagram}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        Instagram
                      </a>
                    )}
                    {contact?.social.facebook && (
                      <a
                        href={contact.social.facebook}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        Facebook
                      </a>
                    )}
                    {contact?.social.tiktok && (
                      <a
                        href={contact.social.tiktok}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        TikTok
                      </a>
                    )}
                    {contact?.social.youtube && (
                      <a
                        href={contact.social.youtube}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline underline-offset-4 hover:text-foreground"
                      >
                        YouTube
                      </a>
                    )}
                  </li>
                )}
              </ul>
            ) : (
              <p>
                Questions about sizing or an order?{" "}
                <Link href="/pages/contact" className="underline underline-offset-4 hover:text-foreground">
                  Reach us here
                </Link>
                .
              </p>
            )}
          </div>
        </div>

        {/* Bottom row: Brand & Enabled Payment Methods only */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label={`${storeName} Home`}>
              <Drip4Logo compact />
            </Link>
            <span>© {storeName} · Dhaka, Bangladesh</span>
          </div>

          {enabledPaymentNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" aria-label="Accepted payment methods">
              {enabledPaymentNames.map((name) => (
                <span
                  key={name}
                  className="rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-foreground/80"
                >
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
