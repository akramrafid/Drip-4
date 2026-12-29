import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, getSqlite, isReadOnlyServerlessRuntime } from "@/db";
import {
  categories,
  orderItems,
  productMedia,
  products,
  productVariants,
  stockMovements,
  storeSettings,
  type ProductStatus,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import type { GarmentKind } from "@/components/ui/product-rail-gallery";
import { isProductionRuntime } from "@/lib/env";
import { pickPublicStoreSettings } from "./store-settings";
import { formatMoneyMinor } from "./money";
import { getEffectiveVariantPriceMinor, resolveProductPricing } from "./pricing";
import { recordSlugRedirect } from "./redirects-service";

export interface HydratedVariant {
  id: string;
  sku: string;
  size: string;
  color: string;
  priceMinor: number;
  stockQuantity: number;
  lowStockThreshold: number;
  allowBackorder: boolean;
  isActive: boolean;
  inStock: boolean;
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export interface HydratedProduct {
  id: string;
  slug: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  categoryId: string;
  categorySlug: string;
  categoryLabel: string;
  garmentKind: GarmentKind;
  colorHex: string;
  status: ProductStatus;
  featured: boolean;
  showOnRail: boolean;
  sortOrder: number;
  basePriceMinor: number;
  salePriceMinor: number | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  effectivePriceMinor: number;
  isOnSale: boolean;
  compareAtPriceMinor: number | null;
  priceFormatted: string;
  details: string[];
  frontImage: string | null;
  backImage: string | null;
  sideImage: string | null;
  fabric: string | null;
  gsm: number | null;
  care: string | null;
  fitNote: string | null;
  madeIn: string | null;
  modelNote: string | null;
  faq: FaqEntry[];
  styleGroup: string | null;
  sizeChartId: string | null;
  videoUrl: string | null;
  gallery: { id: string; src: string; alt: string; label?: string }[];
  variants: HydratedVariant[];
  totalStock: number;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: string;
}

export interface HydratedCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  intro: string | null;
  body: string | null;
  faq: FaqEntry[];
  imageUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  sortOrder: number;
  isVisible: boolean;
  updatedAt: string;
}

export function ensureSeededOnce(): void {
  // Never auto-seed on persistent production servers; seeding is an explicit deploy step (`npm run db:seed`).
  // On read-only serverless runtimes (e.g., Vercel /tmp), cold starts begin with an empty ephemeral DB, so bootstrap catalog data.
  if (isProductionRuntime() && !isReadOnlyServerlessRuntime()) return;
  const db = getDb();
  const hasCat = db.select({ id: categories.id }).from(categories).limit(1).get();
  if (!hasCat) {
    seedDatabase();
  }
}

export function getStoreSettingsMap(): Record<string, string> {
  ensureSeededOnce();
  const db = getDb();
  const rows = db.select().from(storeSettings).all();
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export function getPublicStoreSettings(): Record<string, string> {
  return pickPublicStoreSettings(getStoreSettingsMap());
}

const PRICE_TAG_REGEX = /^৳\s*[\d,]+(?:\.\d+)?$/;

export function stripPriceDetails(details: string[]): string[] {
  return details
    .map((d) => d.trim())
    .filter((d) => Boolean(d) && !PRICE_TAG_REGEX.test(d));
}

function hydrateProducts(rows: (typeof products.$inferSelect)[]): HydratedProduct[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const productIds = rows.map((r) => r.id);
  const categoryIds = Array.from(new Set(rows.map((r) => r.categoryId)));
  const cats = db
    .select()
    .from(categories)
    .where(inArray(categories.id, categoryIds))
    .all();
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const allMedia = db
    .select()
    .from(productMedia)
    .where(inArray(productMedia.productId, productIds))
    .orderBy(asc(productMedia.sortOrder))
    .all();
  const allVariants = db
    .select()
    .from(productVariants)
    .where(inArray(productVariants.productId, productIds))
    .orderBy(asc(productVariants.createdAt))
    .all();

  const mediaByProd = new Map<string, (typeof productMedia.$inferSelect)[]>();
  for (const m of allMedia) {
    const arr = mediaByProd.get(m.productId) ?? [];
    arr.push(m);
    mediaByProd.set(m.productId, arr);
  }

  const variantsByProd = new Map<string, (typeof productVariants.$inferSelect)[]>();
  for (const v of allVariants) {
    const arr = variantsByProd.get(v.productId) ?? [];
    arr.push(v);
    variantsByProd.set(v.productId, arr);
  }

  const now = new Date();
  return rows.map((p) => {
    const cat = catMap.get(p.categoryId);
    const pricing = resolveProductPricing(p, now);
    const effectivePriceMinor = pricing.effectivePriceMinor;
    const media = mediaByProd.get(p.id) ?? [];
    const vars = (variantsByProd.get(p.id) ?? []).map((v) => {
      const priceMinor = getEffectiveVariantPriceMinor(p, v.priceMinor, now);
      return {
        id: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        priceMinor,
        stockQuantity: v.stockQuantity,
        lowStockThreshold: v.lowStockThreshold,
        allowBackorder: v.allowBackorder,
        isActive: v.isActive,
        inStock: v.isActive && (v.stockQuantity > 0 || v.allowBackorder),
      };
    });
    let details: string[] = [];
    try {
      const parsed = JSON.parse(p.detailsJson);
      if (Array.isArray(parsed)) details = stripPriceDetails(parsed.map(String));
    } catch {
      details = [];
    }
    let faq: FaqEntry[] = [];
    if (p.faqJson) {
      try {
        const parsedFaq = JSON.parse(p.faqJson);
        if (Array.isArray(parsedFaq)) {
          faq = parsedFaq.filter(
            (x): x is FaqEntry =>
              typeof x === "object" &&
              x !== null &&
              typeof (x as FaqEntry).question === "string" &&
              typeof (x as FaqEntry).answer === "string",
          );
        }
      } catch {
        faq = [];
      }
    }
    const totalStock = vars.reduce((s, v) => s + (v.isActive ? Math.max(0, v.stockQuantity) : 0), 0);

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      shortDescription: p.shortDescription,
      description: p.description,
      categoryId: p.categoryId,
      categorySlug: cat?.slug ?? "uncategorized",
      categoryLabel: cat?.name ?? "Collection",
      garmentKind: (p.garmentKind as GarmentKind) || "tee",
      colorHex: p.colorHex,
      status: p.status,
      featured: p.featured,
      showOnRail: p.showOnRail,
      sortOrder: p.sortOrder,
      basePriceMinor: p.basePriceMinor,
      salePriceMinor: p.salePriceMinor,
      saleStartsAt: p.saleStartsAt,
      saleEndsAt: p.saleEndsAt,
      effectivePriceMinor,
      isOnSale: pricing.isOnSale,
      compareAtPriceMinor: pricing.compareAtPriceMinor,
      priceFormatted: formatMoneyMinor(effectivePriceMinor),
      details,
      frontImage: p.frontImage,
      backImage: p.backImage,
      sideImage: p.sideImage,
      fabric: p.fabric,
      gsm: p.gsm,
      care: p.care,
      fitNote: p.fitNote,
      madeIn: p.madeIn,
      modelNote: p.modelNote,
      faq,
      styleGroup: p.styleGroup,
      sizeChartId: p.sizeChartId,
      videoUrl: p.videoUrl,
      gallery: media.map((m) => ({
        id: m.id,
        src: m.url,
        alt: m.alt,
        label: m.label ?? undefined,
      })),
      variants: vars,
      totalStock,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      updatedAt: p.updatedAt,
    };
  });
}

export interface CompactSearchProduct {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  categoryLabel: string;
  priceFormatted: string;
  effectivePriceMinor: number;
  frontImage: string | null;
  totalStock: number;
}

export function listCategoryProductCounts(): Map<string, number> {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select({
      categoryId: products.categoryId,
      count: sql<number>`count(*)`,
    })
    .from(products)
    .where(eq(products.status, "published"))
    .groupBy(products.categoryId)
    .all();
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.categoryId, Number(r.count) || 0);
  }
  return map;
}

export function listRailProducts(limit = 12): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .where(and(eq(products.status, "published"), eq(products.showOnRail, true)))
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .limit(Math.max(1, Math.min(12, limit)))
    .all();
  return hydrateProducts(rows);
}

export function listFeaturedProducts(limit = 6): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .where(eq(products.status, "published"))
    .orderBy(desc(products.featured), asc(products.sortOrder), asc(products.createdAt))
    .limit(Math.max(1, Math.min(12, limit)))
    .all();
  return hydrateProducts(rows);
}

export function listPublishedProductsByCategoryId(categoryId: string): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .where(and(eq(products.status, "published"), eq(products.categoryId, categoryId)))
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .all();
  return hydrateProducts(rows);
}

export function listPublishedProductsByStyleGroup(styleGroup: string): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .where(and(eq(products.status, "published"), eq(products.styleGroup, styleGroup)))
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .all();
  return hydrateProducts(rows);
}

export function listRelatedPublishedProducts(
  excludeProductId: string,
  categoryId: string,
  limit = 4,
): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const differentCat = db
    .select()
    .from(products)
    .where(
      and(
        eq(products.status, "published"),
        ne(products.id, excludeProductId),
        ne(products.categoryId, categoryId),
      ),
    )
    .orderBy(desc(products.featured), asc(products.sortOrder))
    .limit(limit * 2)
    .all();
  const sameCat = db
    .select()
    .from(products)
    .where(
      and(
        eq(products.status, "published"),
        ne(products.id, excludeProductId),
        eq(products.categoryId, categoryId),
      ),
    )
    .orderBy(desc(products.featured), asc(products.sortOrder))
    .limit(limit * 2)
    .all();
  const hydrated = hydrateProducts([...differentCat, ...sameCat]);
  return hydrated.filter((p) => p.totalStock > 0).slice(0, limit);
}

export function getMinPublishedPriceMinor(categoryId?: string): number | null {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select({
      basePriceMinor: products.basePriceMinor,
      salePriceMinor: products.salePriceMinor,
      saleStartsAt: products.saleStartsAt,
      saleEndsAt: products.saleEndsAt,
    })
    .from(products)
    .where(
      categoryId
        ? and(eq(products.status, "published"), eq(products.categoryId, categoryId))
        : eq(products.status, "published"),
    )
    .all();
  if (rows.length === 0) return null;
  const now = new Date();
  let min = Infinity;
  for (const r of rows) {
    const eff = resolveProductPricing(r, now).effectivePriceMinor;
    if (eff < min) min = eff;
  }
  return Number.isFinite(min) ? min : null;
}

export function searchPublishedProductsCompact(
  q: string,
  limit = 8,
): CompactSearchProduct[] {
  const needle = q.trim().toLowerCase();
  const capped = Math.max(1, Math.min(24, limit));
  const db = getDb();
  ensureSeededOnce();

  if (!needle) {
    const rows = db
      .select()
      .from(products)
      .where(eq(products.status, "published"))
      .orderBy(desc(products.featured), asc(products.sortOrder), asc(products.createdAt))
      .limit(capped)
      .all();
    return hydrateProducts(rows).map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      categorySlug: p.categorySlug,
      categoryLabel: p.categoryLabel,
      priceFormatted: p.priceFormatted,
      effectivePriceMinor: p.effectivePriceMinor,
      frontImage: p.frontImage,
      totalStock: p.totalStock,
    }));
  }

  const allCats = db.select().from(categories).all();
  const catMap = new Map(allCats.map((c) => [c.id, c]));
  const rows = db
    .select()
    .from(products)
    .where(eq(products.status, "published"))
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .all();

  const matchingRows = rows
    .filter((p) => {
      const cat = catMap.get(p.categoryId);
      const hay = `${p.name} ${p.slug} ${p.shortDescription ?? ""} ${p.description ?? ""} ${p.detailsJson} ${cat?.name ?? ""}`.toLowerCase();
      return hay.includes(needle);
    })
    .slice(0, capped);

  return hydrateProducts(matchingRows).map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    categorySlug: p.categorySlug,
    categoryLabel: p.categoryLabel,
    priceFormatted: p.priceFormatted,
    effectivePriceMinor: p.effectivePriceMinor,
    frontImage: p.frontImage,
    totalStock: p.totalStock,
  }));
}

export function listPublishedProducts(): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .where(eq(products.status, "published"))
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .all();
  return hydrateProducts(rows);
}

export function listAllCategories() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name))
    .all();
}

export function getVisibleCategoryBySlug(slug: string): HydratedCategory | null {
  ensureSeededOnce();
  const db = getDb();
  const row = db
    .select()
    .from(categories)
    .where(eq(categories.slug, slug))
    .get();
  if (!row || !row.isVisible) return null;
  let faq: FaqEntry[] = [];
  if (row.faqJson) {
    try {
      const parsed = JSON.parse(row.faqJson);
      if (Array.isArray(parsed)) faq = parsed;
    } catch {
      faq = [];
    }
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    intro: row.intro,
    body: row.body,
    faq,
    imageUrl: row.imageUrl,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    sortOrder: row.sortOrder,
    isVisible: row.isVisible,
    updatedAt: row.updatedAt,
  };
}

export function getPublishedProductBySlug(slug: string): HydratedProduct | null {
  ensureSeededOnce();
  const db = getDb();
  const row = db
    .select()
    .from(products)
    .where(eq(products.slug, slug))
    .get();
  if (!row || row.status !== "published") return null;
  return hydrateProducts([row])[0] ?? null;
}

export function listAdminProducts(): HydratedProduct[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .orderBy(asc(products.sortOrder), asc(products.createdAt))
    .all();
  return hydrateProducts(rows);
}

export function getAdminProductById(id: string): HydratedProduct | null {
  ensureSeededOnce();
  const db = getDb();
  const row = db.select().from(products).where(eq(products.id, id)).get();
  if (!row) return null;
  return hydrateProducts([row])[0] ?? null;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export interface UpsertProductInput {
  name: string;
  slug?: string;
  categoryId: string;
  shortDescription?: string | null;
  description?: string | null;
  garmentKind?: string;
  colorHex?: string;
  status?: ProductStatus;
  featured?: boolean;
  showOnRail?: boolean;
  sortOrder?: number;
  basePriceMinor: number;
  salePriceMinor?: number | null;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
  details?: string[];
  frontImage?: string | null;
  backImage?: string | null;
  sideImage?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  gallery?: {
    url: string;
    alt: string;
    label?: string | null;
    width?: number | null;
    height?: number | null;
  }[];
  variants?: {
    id?: string;
    sku: string;
    size: string;
    color?: string;
    priceMinor?: number | null;
    stockQuantity: number;
    lowStockThreshold?: number;
    allowBackorder?: boolean;
    isActive?: boolean;
  }[];
}

export function createAdminProduct(
  input: UpsertProductInput,
  actorUserId: string,
): HydratedProduct {
  const sqlite = getSqlite();
  const db = getDb();
  const now = new Date().toISOString();
  const baseSlug = slugify(input.slug || input.name) || `piece-${Date.now()}`;

  const productId = sqlite.transaction(() => {
    let finalSlug = baseSlug;
    let suffix = 2;
    while (db.select({ id: products.id }).from(products).where(eq(products.slug, finalSlug)).get()) {
      finalSlug = `${baseSlug}-${suffix++}`;
    }

    const id = `prod_${crypto.randomUUID().slice(0, 12)}`;
    db.insert(products)
      .values({
        id,
        slug: finalSlug,
        name: input.name.trim(),
        shortDescription: input.shortDescription?.trim() || null,
        description: input.description?.trim() || null,
        categoryId: input.categoryId,
        garmentKind: input.garmentKind || "tee",
        colorHex: input.colorHex || "#141415",
        status: input.status ?? "published",
        featured: input.featured ?? false,
        showOnRail: input.showOnRail ?? true,
        sortOrder: input.sortOrder ?? 99,
        basePriceMinor: input.basePriceMinor,
        salePriceMinor: input.salePriceMinor ?? null,
        saleStartsAt: input.saleStartsAt || null,
        saleEndsAt: input.saleEndsAt || null,
        detailsJson: JSON.stringify(input.details ?? []),
        frontImage: input.frontImage || null,
        backImage: input.backImage || null,
        sideImage: input.sideImage || null,
        seoTitle: input.seoTitle?.trim() || `${input.name.trim()} — DRIP 4`,
        seoDescription: input.seoDescription?.trim() || input.description?.trim() || null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    (input.gallery ?? []).forEach((g, idx) => {
      db.insert(productMedia)
        .values({
          id: crypto.randomUUID(),
          productId: id,
          url: g.url,
          alt: g.alt || input.name,
          label: g.label ?? null,
          kind: "lookbook",
          width: g.width ?? null,
          height: g.height ?? null,
          sortOrder: idx + 1,
          createdAt: now,
        })
        .run();
    });

    const variantsToCreate =
      input.variants && input.variants.length > 0
        ? input.variants
        : ["S", "M", "L", "XL"].map((size) => ({
            sku: `D4-${finalSlug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)}-${size}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
            size,
            color: "Standard",
            priceMinor: null,
            stockQuantity: 10,
            lowStockThreshold: 4,
            allowBackorder: false,
            isActive: true,
          }));

    for (const v of variantsToCreate) {
      const variantId = crypto.randomUUID();
      db.insert(productVariants)
        .values({
          id: variantId,
          productId: id,
          sku: v.sku.trim(),
          size: v.size.trim(),
          color: (v.color ?? "Standard").trim(),
          priceMinor: v.priceMinor ?? null,
          stockQuantity: v.stockQuantity,
          lowStockThreshold: v.lowStockThreshold ?? 4,
          allowBackorder: v.allowBackorder ?? false,
          isActive: v.isActive ?? true,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      if (v.stockQuantity > 0) {
        db.insert(stockMovements)
          .values({
            id: crypto.randomUUID(),
            variantId,
            delta: v.stockQuantity,
            balanceAfter: v.stockQuantity,
            reason: "manual_adjustment",
            referenceType: "product_create",
            referenceId: id,
            note: "Initial stock on product creation",
            actorUserId,
            createdAt: now,
          })
          .run();
      }
    }

    return id;
  }).immediate();

  return getAdminProductById(productId)!;
}

export function updateAdminProduct(
  id: string,
  input: Partial<UpsertProductInput>,
  actorUserId: string,
): HydratedProduct {
  const sqlite = getSqlite();
  const db = getDb();
  const now = new Date().toISOString();

  sqlite.transaction(() => {
    const existing = db.select().from(products).where(eq(products.id, id)).get();
    if (!existing) {
      throw new Error("Product not found.");
    }

    const nextSlug =
      input.slug !== undefined ? slugify(input.slug) || existing.slug : existing.slug;

    db.update(products)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        slug: nextSlug,
        categoryId: input.categoryId ?? existing.categoryId,
        shortDescription:
          input.shortDescription !== undefined
            ? input.shortDescription?.trim() || null
            : existing.shortDescription,
        description:
          input.description !== undefined
            ? input.description?.trim() || null
            : existing.description,
        garmentKind: input.garmentKind ?? existing.garmentKind,
        colorHex: input.colorHex ?? existing.colorHex,
        status: input.status ?? existing.status,
        featured: input.featured ?? existing.featured,
        showOnRail: input.showOnRail ?? existing.showOnRail,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        basePriceMinor: input.basePriceMinor ?? existing.basePriceMinor,
        salePriceMinor:
          input.salePriceMinor !== undefined ? input.salePriceMinor : existing.salePriceMinor,
        saleStartsAt:
          input.saleStartsAt !== undefined ? input.saleStartsAt || null : existing.saleStartsAt,
        saleEndsAt:
          input.saleEndsAt !== undefined ? input.saleEndsAt || null : existing.saleEndsAt,
        detailsJson:
          input.details !== undefined ? JSON.stringify(input.details) : existing.detailsJson,
        frontImage: input.frontImage !== undefined ? input.frontImage : existing.frontImage,
        backImage: input.backImage !== undefined ? input.backImage : existing.backImage,
        sideImage: input.sideImage !== undefined ? input.sideImage : existing.sideImage,
        seoTitle: input.seoTitle !== undefined ? input.seoTitle : existing.seoTitle,
        seoDescription:
          input.seoDescription !== undefined ? input.seoDescription : existing.seoDescription,
        updatedAt: now,
      })
      .where(eq(products.id, id))
      .run();

    if (nextSlug !== existing.slug) {
      recordSlugRedirect(`/products/${existing.slug}`, `/products/${nextSlug}`);
    }

    if (input.gallery !== undefined) {
      db.delete(productMedia).where(eq(productMedia.productId, id)).run();
      input.gallery.forEach((g, idx) => {
        db.insert(productMedia)
          .values({
            id: crypto.randomUUID(),
            productId: id,
            url: g.url,
            alt: g.alt || existing.name,
            label: g.label ?? null,
            kind: "lookbook",
            sortOrder: idx + 1,
            createdAt: now,
          })
          .run();
      });
    }

    if (input.variants !== undefined) {
      for (const v of input.variants) {
        if (v.id) {
          const prev = db
            .select()
            .from(productVariants)
            .where(eq(productVariants.id, v.id))
            .get();
          if (prev && prev.productId === id) {
            const delta = v.stockQuantity - prev.stockQuantity;
            db.update(productVariants)
              .set({
                sku: v.sku.trim(),
                size: v.size.trim(),
                color: (v.color ?? prev.color).trim(),
                priceMinor: v.priceMinor !== undefined ? v.priceMinor : prev.priceMinor,
                stockQuantity: v.stockQuantity,
                lowStockThreshold: v.lowStockThreshold ?? prev.lowStockThreshold,
                allowBackorder: v.allowBackorder ?? prev.allowBackorder,
                isActive: v.isActive ?? prev.isActive,
                updatedAt: now,
              })
              .where(eq(productVariants.id, v.id))
              .run();

            if (delta !== 0) {
              db.insert(stockMovements)
                .values({
                  id: crypto.randomUUID(),
                  variantId: v.id,
                  delta,
                  balanceAfter: v.stockQuantity,
                  reason: "manual_adjustment",
                  referenceType: "product_edit",
                  referenceId: id,
                  note: "Stock updated in product editor",
                  actorUserId,
                  createdAt: now,
                })
                .run();
            }
          }
        } else {
          const newVarId = crypto.randomUUID();
          db.insert(productVariants)
            .values({
              id: newVarId,
              productId: id,
              sku: v.sku.trim(),
              size: v.size.trim(),
              color: (v.color ?? "Standard").trim(),
              priceMinor: v.priceMinor ?? null,
              stockQuantity: v.stockQuantity,
              lowStockThreshold: v.lowStockThreshold ?? 4,
              allowBackorder: v.allowBackorder ?? false,
              isActive: v.isActive ?? true,
              createdAt: now,
              updatedAt: now,
            })
            .run();

          if (v.stockQuantity > 0) {
            db.insert(stockMovements)
              .values({
                id: crypto.randomUUID(),
                variantId: newVarId,
                delta: v.stockQuantity,
                balanceAfter: v.stockQuantity,
                reason: "manual_adjustment",
                referenceType: "product_edit",
                referenceId: id,
                note: "New variant created",
                actorUserId,
                createdAt: now,
              })
              .run();
          }
        }
      }
    }
  }).immediate();

  return getAdminProductById(id)!;
}

export function archiveAdminProduct(id: string): HydratedProduct {
  const db = getDb();
  const existing = db.select().from(products).where(eq(products.id, id)).get();
  if (!existing) throw new Error("Product not found.");
  db.update(products)
    .set({
      status: "archived",
      showOnRail: false,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(products.id, id))
    .run();
  return getAdminProductById(id)!;
}

export function deleteAdminProduct(
  id: string,
  options?: { permanent?: boolean },
): { action: "archived" | "deleted" } {
  const db = getDb();
  const existing = db.select().from(products).where(eq(products.id, id)).get();
  if (!existing) throw new Error("Product not found.");

  if (!options?.permanent) {
    archiveAdminProduct(id);
    return { action: "archived" };
  }

  if (existing.status !== "draft") {
    throw new Error(
      "Only draft products that have never been ordered can be permanently deleted. Archive this product instead to preserve history.",
    );
  }

  const ordered = db
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(eq(orderItems.productId, id))
    .limit(1)
    .get();
  if (ordered) {
    throw new Error(
      "This product appears in order history and cannot be permanently deleted. Archive it instead.",
    );
  }

  db.delete(products).where(eq(products.id, id)).run();
  return { action: "deleted" };
}
