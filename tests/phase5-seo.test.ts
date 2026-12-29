import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDbForTests, getDb } from "@/db";
import { products, productVariants } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  getPublishedProductBySlug,
  listAllCategories,
  listPublishedProducts,
  listRailProducts,
  searchPublishedProductsCompact,
  updateAdminProduct,
} from "@/lib/domain/catalog-service";
import { listAllCmsPages, updateCmsPage } from "@/lib/domain/cms-service";
import { findRedirectForPath, recordSlugRedirect } from "@/lib/domain/redirects-service";
import {
  buildCategoryMetadata,
  buildCmsPageMetadata,
  buildProductMetadata,
} from "@/lib/seo/metadata";
import {
  buildCategoryJsonLd,
  buildHomeJsonLd,
  buildProductJsonLd,
} from "@/lib/seo/structured-data";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-phase5-"));
const dbPath = path.join(tmpDir, "test.db");

beforeAll(() => {
  process.env.DATABASE_PATH = dbPath;
  process.env.NEXT_PUBLIC_SITE_URL = "https://drip4.store";
  closeDbForTests();
  seedDatabase();
});

afterAll(() => {
  closeDbForTests();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase 5 — Technical SEO, Redirects, Metadata, Sitemap & Slim Payloads", () => {
  it("5.1: auto-records 308 redirects on product & page slug changes and collapses chains", () => {
    const prod = getPublishedProductBySlug("chocolate-hoodie")!;
    expect(prod).toBeTruthy();

    updateAdminProduct(prod.id, { slug: "chocolate-hoodie-v2" }, "staff_test");
    expect(findRedirectForPath("/products/chocolate-hoodie")).toEqual({
      toPath: "/products/chocolate-hoodie-v2",
      statusCode: 308,
    });

    // Rename back -> original redirect is cleaned up and reverse redirect exists without loop
    updateAdminProduct(prod.id, { slug: "chocolate-hoodie" }, "staff_test");
    expect(findRedirectForPath("/products/chocolate-hoodie")).toBeNull();
    expect(findRedirectForPath("/products/chocolate-hoodie-v2")).toEqual({
      toPath: "/products/chocolate-hoodie",
      statusCode: 308,
    });

    // Chain collapsing: /old-a -> /old-b then /old-b -> /new-c updates /old-a directly to /new-c
    recordSlugRedirect("/pages/old-a", "/pages/old-b");
    recordSlugRedirect("/pages/old-b", "/pages/new-c");
    expect(findRedirectForPath("/pages/old-a")?.toPath).toBe("/pages/new-c");

    // CMS slug change auto-records redirect
    const faq = listAllCmsPages().find((p) => p.slug === "faq")!;
    updateCmsPage(faq.id, { slug: "questions" });
    expect(findRedirectForPath("/pages/faq")?.toPath).toBe("/pages/questions");
    updateCmsPage(faq.id, { slug: "faq" });
    expect(findRedirectForPath("/pages/questions")?.toPath).toBe("/pages/faq");
  });

  it("5.2 & 5.3: generates unique SEO 2 titles, descriptions, clean canonicals & SEO 3 robots.txt", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    const disallowed = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow];
    expect(disallowed).toContain("/admin");
    expect(disallowed).toContain("/api/");
    // SEO 3: Allow /cart, /checkout, /account, /orders/* so search engines see `noindex`
    expect(disallowed).not.toContain("/account");
    expect(disallowed).not.toContain("/checkout");
    expect(disallowed).not.toContain("/cart");

    const cats = listAllCategories().filter((c) => c.isVisible);
    const hoodies = cats.find((c) => c.slug === "hoodies")!;
    const cleanCatMeta = buildCategoryMetadata({
      category: { ...hoodies, faq: [] },
      minPriceMinor: 99900,
      page: 1,
      hasFiltersOrSort: false,
    });
    expect(cleanCatMeta.alternates?.canonical).toBe("/shop/hoodies");
    expect(cleanCatMeta.description).toContain("৳999");

    // Filtered category canonical points to clean category page with no noindex
    const filteredCatMeta = buildCategoryMetadata({
      category: { ...hoodies, faq: [] },
      minPriceMinor: 99900,
      page: 2,
      hasFiltersOrSort: true,
    });
    expect(filteredCatMeta.alternates?.canonical).toBe("/shop/hoodies");
    expect(filteredCatMeta.robots).toBeUndefined();

    // Page 2 unfiltered category is self-canonical
    const page2Meta = buildCategoryMetadata({
      category: { ...hoodies, faq: [] },
      minPriceMinor: 99900,
      page: 2,
      hasFiltersOrSort: false,
    });
    expect(page2Meta.alternates?.canonical).toBe("/shop/hoodies?page=2");

    // Product metadata keeps clean canonical and matches live DB price
    const prod = getPublishedProductBySlug("chocolate-hoodie")!;
    const prodMeta = buildProductMetadata(prod);
    expect(prodMeta.alternates?.canonical).toBe("/products/chocolate-hoodie");
    expect(prodMeta.description).toContain("৳1,700");

    // CMS metadata
    const faqPage = listAllCmsPages().find((p) => p.slug === "faq")!;
    const faqMeta = buildCmsPageMetadata(faqPage);
    expect(faqMeta.alternates?.canonical).toBe("/pages/faq");
  });

  it("5.4: sitemap includes home, /shop, categories, /size-guide, products & CMS pages with lastModified and omits /orders/track", async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://drip4.store/");
    expect(urls).toContain("https://drip4.store/shop");
    expect(urls).toContain("https://drip4.store/size-guide");
    expect(urls).toContain("https://drip4.store/shop/hoodies");
    expect(urls).toContain("https://drip4.store/shop/full-sleeves");
    expect(urls).toContain("https://drip4.store/shop/knitwear");
    expect(urls).toContain("https://drip4.store/products/chocolate-hoodie");
    expect(urls).toContain("https://drip4.store/pages/faq");

    // Must exclude non-indexable pages
    expect(urls).not.toContain("https://drip4.store/orders/track");
    expect(urls).not.toContain("https://drip4.store/cart");
    expect(urls).not.toContain("https://drip4.store/checkout");
    expect(urls).not.toContain("https://drip4.store/account");

    // Every entry has a real lastModified date
    for (const e of entries) {
      expect(e.lastModified).toBeInstanceOf(Date);
    }
  });

  it("5.5: builds valid SEO 4 structured data matching visible store/category/product facts", () => {
    const shell = getStorefrontShellData();
    const homeLd = buildHomeJsonLd({
      storeName: "DRIP 4",
      contact: shell.contact,
      deliverySummary: shell.deliverySummary,
    });
    expect(homeLd["@graph"][0]["@type"]).toBe("OnlineStore");
    expect(homeLd["@graph"][1]["@type"]).toBe("WebSite");

    const allProducts = listPublishedProducts();
    const catLd = buildCategoryJsonLd({
      name: "Hoodies",
      description: "Streetwear hoodies from Dhaka.",
      path: "/shop/hoodies",
      products: allProducts.filter((p) => p.categorySlug === "hoodies"),
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Hoodies", path: "/shop/hoodies" },
      ],
    });
    expect(catLd["@graph"].map((g) => g["@type"])).toEqual([
      "CollectionPage",
      "ItemList",
      "BreadcrumbList",
    ]);

    const choc = getPublishedProductBySlug("chocolate-hoodie")!;
    const prodLd = buildProductJsonLd({
      product: choc,
      storeName: "DRIP 4",
      deliverySummary: shell.deliverySummary,
      reviews: { count: 0, averageRating: 0 },
    });
    const group = prodLd["@graph"][0] as Record<string, unknown>;
    expect(group["@type"]).toBe("ProductGroup");
    expect(group.aggregateRating).toBeUndefined(); // Never fake ratings
    const variants = group.hasVariant as Record<string, unknown>[];
    expect(variants.length).toBe(choc.variants.filter((v) => v.isActive).length);
    const firstOffer = variants[0].offers as Record<string, unknown>;
    expect(firstOffer.priceCurrency).toBe("BDT");
    expect(firstOffer.price).toBe("1700.00");
    expect(prodLd["@graph"][1]["@type"]).toBe("BreadcrumbList");
  });

  it("5.7: shell data omits full catalog, rail caps at 12, and compact search caps at 8 even with 200 extra products", () => {
    const shellBefore = getStorefrontShellData();
    const sizeBefore = JSON.stringify(shellBefore).length;

    const db = getDb();
    const hoodieCat = listAllCategories().find((c) => c.slug === "hoodies")!;
    const now = new Date().toISOString();

    for (let i = 0; i < 200; i++) {
      const id = `prod_bulk_${i}`;
      db.insert(products)
        .values({
          id,
          slug: `bulk-hoodie-${i}`,
          name: `Bulk Test Hoodie ${i}`,
          categoryId: hoodieCat.id,
          garmentKind: "hoodie",
          colorHex: "#111111",
          status: "published",
          featured: false,
          showOnRail: true,
          sortOrder: 500 + i,
          basePriceMinor: 150000,
          detailsJson: "[]",
          createdAt: now,
          updatedAt: now,
        })
        .run();
      db.insert(productVariants)
        .values({
          id: `var_bulk_${i}`,
          productId: id,
          sku: `D4-BULK-${i}-M`,
          size: "M",
          color: "Black",
          stockQuantity: 5,
          lowStockThreshold: 2,
          allowBackorder: false,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    const shell = getStorefrontShellData();
    const sizeAfter = JSON.stringify(shell).length;
    expect("products" in shell).toBe(false);
    expect(shell.totalPublishedCount).toBeGreaterThanOrEqual(206);
    expect(sizeAfter).toBeLessThan(4000);
    expect(sizeAfter).toBeLessThan(sizeBefore * 1.1);

    const rail = listRailProducts(12);
    expect(rail.length).toBe(12);

    const searchRes = searchPublishedProductsCompact("Bulk Test Hoodie", 8);
    expect(searchRes.length).toBe(8);
  });
});
