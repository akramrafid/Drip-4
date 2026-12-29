import type { Metadata } from "next";
import { formatMoneyMinor } from "@/lib/domain/money";
import type { HydratedCategory, HydratedProduct } from "@/lib/domain/catalog-service";

export const DEFAULT_OG_IMAGE = "/lookbook/bredrin-hoodie-front.jpeg";

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    const normalized = /^https?:\/\//i.test(vercelHost) ? vercelHost : `https://${vercelHost}`;
    return normalized.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

export function getMetadataBase(): URL {
  try {
    return new URL(getSiteUrl());
  } catch {
    return new URL("http://localhost:3000");
  }
}

export function toAbsoluteMediaUrl(pathOrUrl: string | null | undefined): string {
  const siteUrl = getSiteUrl();
  if (!pathOrUrl) return `${siteUrl}${DEFAULT_OG_IMAGE}`;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl;
  return `${siteUrl}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function formatTitleObject(raw: string): Metadata["title"] {
  const trimmed = raw.trim();
  if (/DRIP\s*4/i.test(trimmed)) {
    return { absolute: trimmed };
  }
  return trimmed;
}

const CATEGORY_SEO_DEFAULTS: Record<
  string,
  { title: string; description: (minPrice: string) => string }
> = {
  "full-sleeves": {
    title: "Full Sleeve T-Shirts in Bangladesh | DRIP 4",
    description: (minPrice) =>
      `Boxy full sleeve tees with Adrenaline script down both sleeves, in black and off-white. From ${minPrice}, cash on delivery.`,
  },
  hoodies: {
    title: "Streetwear Hoodies in Bangladesh | DRIP 4",
    description: (minPrice) =>
      `Streetwear hoodies with bold prints and stitched details, sizes S to XL. From ${minPrice}, with cash on delivery in Bangladesh.`,
  },
  knitwear: {
    title: "Chunky Knit Sweaters in Bangladesh | DRIP 4",
    description: (minPrice) =>
      `Chunky ribbed pullover sweaters in cobalt blue and butter yellow, sizes S to XL. From ${minPrice}, with cash on delivery.`,
  },
};

const PRODUCT_SEO_DEFAULTS: Record<
  string,
  { title: string; description: (price: string) => string }
> = {
  "black-full-sleeve": {
    title: "Black Full Sleeve T-Shirt, Adrenaline Print | DRIP 4",
    description: (price) =>
      `Boxy black full sleeve with white Adrenaline script down both sleeves. ${price}, sizes S to XL, cash on delivery in Bangladesh.`,
  },
  "white-full-sleeve": {
    title: "Off-White Full Sleeve T-Shirt, Adrenaline | DRIP 4",
    description: (price) =>
      `Boxy off-white full sleeve with black Adrenaline script down both sleeves. ${price}, sizes S to XL, with cash on delivery.`,
  },
  "chocolate-hoodie": {
    title: "Chocolate Brown Hoodie with Stitched 4 | DRIP 4",
    description: (price) =>
      `Heavyweight chocolate fleece hoodie with raw hem, wide cuffs and a stitched 4 on the back. ${price}, S to XL, cash on delivery.`,
  },
  "bredrin-black-hoodie": {
    title: "Bredrin Black Hoodie with Red Panels | DRIP 4",
    description: (price) =>
      `Black pullover hoodie with red shoulder panels, a front pocket and a Bredrin chest print. ${price}, S to XL, cash on delivery.`,
  },
  "blue-pullover-sweater": {
    title: "Blue Chunky Knit Pullover Sweater | DRIP 4",
    description: (price) =>
      `Cobalt blue chunky ribbed pullover with raglan sleeves and red cuff embroidery. ${price}, sizes S to XL, cash on delivery.`,
  },
  "yellow-pullover-sweater": {
    title: "Yellow Chunky Knit Pullover Sweater | DRIP 4",
    description: (price) =>
      `Butter yellow chunky ribbed pullover with raglan sleeves and red cuff embroidery. ${price}, sizes S to XL, cash on delivery.`,
  },
};

const CMS_SEO_DEFAULTS: Record<string, { title: string; description: string }> = {
  "shipping-returns": {
    title: "Delivery, Exchange & Returns | DRIP 4",
    description:
      "Delivery fees and times for Dhaka and all of Bangladesh, plus how to exchange a size or return a DRIP 4 item step by step.",
  },
  faq: {
    title: "Questions & Answers | DRIP 4",
    description:
      "Quick answers about DRIP 4 sizes, cash on delivery, bKash and Nagad payment, delivery time, exchanges and order tracking.",
  },
  about: {
    title: "About DRIP 4 — Streetwear Studio in Sylhet | DRIP 4",
    description:
      "Learn about DRIP 4, our Sylhet streetwear studio, and how we design heavyweight hoodies, boxy full sleeves, and chunky knitwear.",
  },
  contact: {
    title: "Contact DRIP 4 Support | DRIP 4",
    description:
      "Get in touch with the DRIP 4 team in Sylhet for sizing help, order updates, delivery questions, and size exchanges.",
  },
  "privacy-policy": {
    title: "Privacy Policy | DRIP 4",
    description:
      "How DRIP 4 collects, uses, and protects your order, delivery, and contact information when shopping in Bangladesh.",
  },
  terms: {
    title: "Terms & Conditions | DRIP 4",
    description:
      "Plain-language terms for ordering, pricing in BDT, delivery timelines, cash on delivery, and exchanges at DRIP 4.",
  },
};

function firstSentence(text: string | null | undefined): string {
  if (!text) return "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  const match = cleaned.match(/^[^.!?]+[.!?]/);
  return match ? match[0].trim() : cleaned.slice(0, 110);
}

export function buildCategoryMetadata(params: {
  category: HydratedCategory;
  minPriceMinor: number | null;
  previewImage?: string | null;
  page?: number;
  hasFiltersOrSort?: boolean;
}): Metadata {
  const { category, minPriceMinor, previewImage, page = 1, hasFiltersOrSort = false } = params;
  const minPrice = minPriceMinor !== null ? formatMoneyMinor(minPriceMinor) : "৳999";
  const preset = CATEGORY_SEO_DEFAULTS[category.slug];

  const baseTitle =
    category.seoTitle?.trim() || preset?.title || `${category.name} in Bangladesh | DRIP 4`;
  const title =
    page > 1 && !hasFiltersOrSort
      ? baseTitle.replace(/\s*\|\s*DRIP 4$/i, "") + ` — Page ${page} | DRIP 4`
      : baseTitle;

  const rawDesc =
    category.seoDescription?.trim() ||
    preset?.description(minPrice) ||
    category.intro ||
    category.description ||
    `Shop DRIP 4 ${category.name.toLowerCase()} from ${minPrice} with cash on delivery across Bangladesh.`;
  const description = rawDesc.replace(/\{minPrice\}/g, minPrice);

  // SEO 3: filtered/sorted -> canonical to clean category page (no noindex); page 2+ -> self-canonical
  const canonicalPath =
    page > 1 && !hasFiltersOrSort ? `/shop/${category.slug}?page=${page}` : `/shop/${category.slug}`;
  const ogImg = toAbsoluteMediaUrl(previewImage || category.imageUrl || DEFAULT_OG_IMAGE);

  return {
    title: formatTitleObject(title),
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      type: "website",
      images: [{ url: ogImg }],
    },
  };
}

export function buildProductMetadata(product: HydratedProduct): Metadata {
  const price = formatMoneyMinor(product.effectivePriceMinor);
  const preset = PRODUCT_SEO_DEFAULTS[product.slug];

  const hasCustomSeoTitle =
    Boolean(product.seoTitle?.trim()) &&
    product.seoTitle!.trim() !== `${product.name} — DRIP 4` &&
    product.seoTitle!.trim() !== `${product.name} | DRIP 4`;

  const title = hasCustomSeoTitle
    ? product.seoTitle!.trim()
    : preset?.title || `${product.name} | DRIP 4`;

  const activeSizes = product.variants
    .filter((v) => v.isActive)
    .map((v) => v.size)
    .filter((s, i, a) => a.indexOf(s) === i);
  const sizesLabel =
    activeSizes.length > 1
      ? `${activeSizes[0]} to ${activeSizes[activeSizes.length - 1]}`
      : activeSizes[0] || "S to XL";

  const hasCustomSeoDesc =
    Boolean(product.seoDescription?.trim()) &&
    product.seoDescription!.trim() !== (product.description?.trim() ?? "");

  const fallbackLead = firstSentence(product.shortDescription || product.description);
  const fallbackDesc = fallbackLead
    ? `${fallbackLead} ${price}, sizes ${sizesLabel}, cash on delivery.`
    : `${product.name} from DRIP 4. ${price}, sizes ${sizesLabel}, cash on delivery in Bangladesh.`;

  const rawProductDesc = hasCustomSeoDesc
    ? product.seoDescription!.trim()
    : preset?.description(price) || fallbackDesc;
  const description = rawProductDesc.replace(/\{price\}/g, price);

  const canonicalPath = `/products/${product.slug}`;
  const ogImg = toAbsoluteMediaUrl(product.frontImage || product.gallery[0]?.src || DEFAULT_OG_IMAGE);

  return {
    title: formatTitleObject(title),
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      type: "website",
      images: [{ url: ogImg }],
    },
  };
}

export function buildCmsPageMetadata(page: {
  slug: string;
  title: string;
  excerpt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
}): Metadata {
  const preset = CMS_SEO_DEFAULTS[page.slug];
  const hasCustomTitle =
    Boolean(page.seoTitle?.trim()) && page.seoTitle!.trim() !== `${page.title} — DRIP 4`;
  const title = hasCustomTitle
    ? page.seoTitle!.trim()
    : preset?.title || `${page.title} | DRIP 4`;

  const hasCustomDesc =
    Boolean(page.seoDescription?.trim()) &&
    page.seoDescription!.trim() !== (page.excerpt?.trim() ?? "");
  const description = hasCustomDesc
    ? page.seoDescription!.trim()
    : preset?.description || page.excerpt || `${page.title} — DRIP 4 Bangladesh.`;

  const canonicalPath = `/pages/${page.slug}`;
  const ogImg = toAbsoluteMediaUrl(DEFAULT_OG_IMAGE);

  return {
    title: formatTitleObject(title),
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      type: "website",
      images: [{ url: ogImg }],
    },
  };
}
