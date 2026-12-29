import type { HydratedProduct } from "@/lib/domain/catalog-service";
import type {
  StorefrontContactInfo,
  StorefrontDeliverySummary,
} from "@/lib/storefront/shell-data";
import { DEFAULT_OG_IMAGE, getSiteUrl, toAbsoluteMediaUrl } from "./metadata";

function buildReturnPolicy(returnWindowDays: number) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BD",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: returnWindowDays,
    returnMethod: "https://schema.org/ReturnByMail",
  };
}

function buildShippingDetails(deliverySummary: StorefrontDeliverySummary) {
  const details: Record<string, unknown>[] = [];
  if (deliverySummary.dhakaRateMinor !== null) {
    details.push({
      "@type": "OfferShippingDetails",
      shippingRate: {
        "@type": "MonetaryAmount",
        value: (deliverySummary.dhakaRateMinor / 100).toFixed(2),
        currency: "BDT",
      },
      shippingDestination: {
        "@type": "DefinedRegion",
        addressCountry: "BD",
        addressRegion: "Dhaka",
      },
    });
  }
  if (deliverySummary.outsideRateMinor !== null) {
    details.push({
      "@type": "OfferShippingDetails",
      shippingRate: {
        "@type": "MonetaryAmount",
        value: (deliverySummary.outsideRateMinor / 100).toFixed(2),
        currency: "BDT",
      },
      shippingDestination: {
        "@type": "DefinedRegion",
        addressCountry: "BD",
      },
    });
  }
  return details;
}

export function buildHomeJsonLd(params: {
  storeName: string;
  contact: StorefrontContactInfo;
  deliverySummary: StorefrontDeliverySummary;
}) {
  const siteUrl = getSiteUrl();
  const sameAs = [
    params.contact.social.instagram,
    params.contact.social.facebook,
    params.contact.social.tiktok,
    params.contact.social.youtube,
  ].filter(Boolean);

  const onlineStore: Record<string, unknown> = {
    "@type": "OnlineStore",
    "@id": `${siteUrl}/#store`,
    name: params.storeName || "DRIP 4",
    url: siteUrl,
    logo: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE),
    hasMerchantReturnPolicy: buildReturnPolicy(params.deliverySummary.returnWindowDays),
  };

  if (params.contact.phone) onlineStore.telephone = params.contact.phone;
  if (params.contact.email) onlineStore.email = params.contact.email;
  if (params.contact.address) {
    onlineStore.address = {
      "@type": "PostalAddress",
      streetAddress: params.contact.address,
      addressLocality: "Sylhet",
      addressCountry: "BD",
    };
  }
  if (sameAs.length > 0) onlineStore.sameAs = sameAs;

  const website = {
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: params.storeName || "DRIP 4",
    url: siteUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/shop?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [onlineStore, website],
  };
}

export function buildCategoryJsonLd(params: {
  name: string;
  description: string;
  path: string;
  products: HydratedProduct[];
  breadcrumbs: { name: string; path: string }[];
}) {
  const siteUrl = getSiteUrl();
  const url = `${siteUrl}${params.path}`;

  const itemList = {
    "@type": "ItemList",
    "@id": `${url}#items`,
    numberOfItems: params.products.length,
    itemListElement: params.products.map((p, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${siteUrl}/products/${p.slug}`,
      name: p.name,
      image: toAbsoluteMediaUrl(p.frontImage || p.gallery[0]?.src),
    })),
  };

  const collectionPage = {
    "@type": "CollectionPage",
    "@id": url,
    url,
    name: params.name,
    description: params.description,
    mainEntity: { "@id": `${url}#items` },
  };

  const breadcrumbList = {
    "@type": "BreadcrumbList",
    itemListElement: params.breadcrumbs.map((b, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: b.name,
      item: `${siteUrl}${b.path}`,
    })),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [collectionPage, itemList, breadcrumbList],
  };
}

export function buildProductJsonLd(params: {
  product: HydratedProduct;
  storeName: string;
  deliverySummary: StorefrontDeliverySummary;
  reviews: { count: number; averageRating: number };
}) {
  const { product, storeName, deliverySummary, reviews } = params;
  const siteUrl = getSiteUrl();
  const productUrl = `${siteUrl}/products/${product.slug}`;
  const images = [
    ...(product.frontImage ? [toAbsoluteMediaUrl(product.frontImage)] : []),
    ...product.gallery.map((g) => toAbsoluteMediaUrl(g.src)),
  ];
  const shippingDetails = buildShippingDetails(deliverySummary);
  const returnPolicy = buildReturnPolicy(deliverySummary.returnWindowDays);

  const activeVariants = product.variants.filter((v) => v.isActive);
  const hasVariant = activeVariants.map((variant) => ({
    "@type": "Product",
    sku: variant.sku,
    name: `${product.name} — ${variant.size}`,
    size: variant.size,
    color: variant.color || undefined,
    image: images.length > 0 ? images : undefined,
    description: product.description || product.shortDescription || undefined,
    brand: { "@type": "Brand", name: storeName || "DRIP 4" },
    offers: {
      "@type": "Offer",
      url: `${productUrl}?size=${encodeURIComponent(variant.size)}`,
      priceCurrency: "BDT",
      price: (variant.priceMinor / 100).toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability: variant.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      ...(shippingDetails.length > 0 ? { shippingDetails } : {}),
      hasMerchantReturnPolicy: returnPolicy,
    },
  }));

  const productGroup: Record<string, unknown> = {
    "@type": "ProductGroup",
    "@id": `${productUrl}#product`,
    productGroupID: product.styleGroup || product.slug,
    name: product.name,
    description: product.description || product.shortDescription || undefined,
    url: productUrl,
    image: images.length > 0 ? images : undefined,
    brand: { "@type": "Brand", name: storeName || "DRIP 4" },
    variesBy: ["https://schema.org/size"],
    hasVariant,
  };

  if (reviews.count > 0) {
    productGroup.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: reviews.averageRating,
      reviewCount: reviews.count,
    };
  }

  const breadcrumbList = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/` },
      {
        "@type": "ListItem",
        position: 2,
        name: product.categoryLabel,
        item: `${siteUrl}/shop/${product.categorySlug}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: product.name,
        item: productUrl,
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [productGroup, breadcrumbList],
  };
}

export function buildArticleJsonLd(params: {
  slug: string;
  title: string;
  description: string;
  authorName: string;
  coverImage?: string | null;
  publishedAt?: string | null;
  updatedAt: string;
}) {
  const siteUrl = getSiteUrl();
  const url = `${siteUrl}/blog/${params.slug}`;

  const article: Record<string, unknown> = {
    "@type": "Article",
    "@id": `${url}#article`,
    headline: params.title,
    description: params.description,
    url,
    author: {
      "@type": "Organization",
      name: params.authorName || "DRIP 4 Studio",
    },
    publisher: {
      "@type": "Organization",
      name: "DRIP 4",
      logo: {
        "@type": "ImageObject",
        url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE),
      },
    },
    datePublished: params.publishedAt || params.updatedAt,
    dateModified: params.updatedAt,
    image: toAbsoluteMediaUrl(params.coverImage || DEFAULT_OG_IMAGE),
  };

  const breadcrumbList = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/` },
      { "@type": "ListItem", position: 2, name: "Journal", item: `${siteUrl}/blog` },
      { "@type": "ListItem", position: 3, name: params.title, item: url },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [article, breadcrumbList],
  };
}
