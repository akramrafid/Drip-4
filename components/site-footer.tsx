import { Drip4Mark } from "@/components/drip4-mark";
import BeamWordmarkFooter, {
  type FooterColumn,
  type FooterCredit,
  type FooterSocial,
} from "@/components/ui/beam-wordmark-footer";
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

  // Only surface social links the store owner has actually configured.
  const socials: FooterSocial[] = [];
  if (contact?.social.instagram) {
    socials.push({ label: "Instagram", href: contact.social.instagram, icon: "instagram" });
  }
  if (contact?.social.facebook) {
    socials.push({ label: "Facebook", href: contact.social.facebook, icon: "facebook" });
  }
  if (contact?.social.tiktok) {
    socials.push({ label: "TikTok", href: contact.social.tiktok, icon: "tiktok" });
  }
  if (contact?.social.youtube) {
    socials.push({ label: "YouTube", href: contact.social.youtube, icon: "youtube" });
  }

  // Real studio facts & live payment methods only (no fabricated placeholder details).
  const credits: FooterCredit[] = [
    { lead: "Streetwear studio in ", label: "Sylhet, Bangladesh" },
  ];

  if (contact?.phone) {
    credits.push({
      lead: "Phone: ",
      label: contact.phone,
      href: `tel:${contact.phone}`,
    });
  }
  if (contact?.whatsapp) {
    credits.push({
      lead: "Support: ",
      label: "WhatsApp",
      href: `https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`,
    });
  }
  if (contact?.email) {
    credits.push({
      lead: "Email: ",
      label: contact.email,
      href: `mailto:${contact.email}`,
    });
  }
  if (contact?.hours) {
    credits.push({ label: contact.hours });
  }
  if (contact?.address) {
    credits.push({ label: contact.address });
  }
  if (enabledPaymentNames.length > 0) {
    credits.push({
      lead: "Payments: ",
      label: enabledPaymentNames.join(" · "),
    });
  }

  const columns: FooterColumn[] = [
    {
      title: "Shop",
      links: [
        { label: "Shop all", href: "/shop" },
        ...categories.map((cat) => ({
          label: cat.name,
          href: `/shop/${cat.slug}`,
        })),
      ],
    },
    {
      title: "Help",
      links: [
        { label: "Track order", href: "/orders/track" },
        { label: "Delivery & returns", href: "/pages/shipping-returns" },
        { label: "Size guide", href: "/size-guide" },
        { label: "FAQ", href: "/pages/faq" },
        { label: "Contact", href: "/pages/contact" },
      ],
    },
    {
      title: "Studio",
      links: [
        { label: "Home", href: "/" },
        { label: "Our story", href: "/pages/about" },
        { label: "Journal", href: "/blog" },
        { label: "Account", href: "/account" },
        { label: "Privacy policy", href: "/pages/privacy-policy" },
        { label: "Terms", href: "/pages/terms" },
        ...extraPages.map((pg) => ({
          label: pg.title,
          href: `/pages/${pg.slug}`,
        })),
      ],
    },
  ];

  return (
    <BeamWordmarkFooter
      brand={storeName}
      wordmark={storeName}
      company={`${storeName} · Sylhet, Bangladesh`}
      year={2026}
      socials={socials}
      credits={credits}
      columns={columns}
      cut={0.04}
      background="#09090b"
      ink="#fafafa"
      muted="#a1a1aa"
      accent="#e4e4e7"
      wordTop="#2c2c30"
      wordFoot="#09090b"
      wordWeight={700}
      brandBadge={
        <span className="inline-flex items-center gap-2.5 text-[#fafafa]">
          <Drip4Mark className="size-7 shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.28em] leading-none">
            {storeName}
          </span>
        </span>
      }
    />
  );
}
