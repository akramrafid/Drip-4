import crypto from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cmsPages } from "@/db/schema";
import { ensureSeededOnce, slugify } from "./catalog-service";
import { recordSlugRedirect } from "./redirects-service";

export function listPublishedFooterPages() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select({
      id: cmsPages.id,
      slug: cmsPages.slug,
      title: cmsPages.title,
    })
    .from(cmsPages)
    .where(and(eq(cmsPages.status, "published"), eq(cmsPages.showInFooter, true)))
    .orderBy(asc(cmsPages.sortOrder), asc(cmsPages.title))
    .all();
}

export function listAllPublishedCmsPages() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select({
      id: cmsPages.id,
      slug: cmsPages.slug,
      title: cmsPages.title,
      updatedAt: cmsPages.updatedAt,
    })
    .from(cmsPages)
    .where(eq(cmsPages.status, "published"))
    .orderBy(asc(cmsPages.sortOrder), asc(cmsPages.title))
    .all();
}

export function listAllCmsPages() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(cmsPages)
    .orderBy(asc(cmsPages.sortOrder), asc(cmsPages.title))
    .all();
}

export function getPublishedCmsPageBySlug(slug: string) {
  ensureSeededOnce();
  const db = getDb();
  const row = db.select().from(cmsPages).where(eq(cmsPages.slug, slug)).get();
  if (!row || row.status !== "published") return null;
  return row;
}

export function createCmsPage(input: {
  title: string;
  slug?: string;
  excerpt?: string | null;
  contentMarkdown: string;
  status?: "draft" | "published";
  showInFooter?: boolean;
  sortOrder?: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
}) {
  const db = getDb();
  const baseSlug = slugify(input.slug || input.title) || `page-${Date.now()}`;
  const dup = db.select({ id: cmsPages.id }).from(cmsPages).where(eq(cmsPages.slug, baseSlug)).get();
  if (dup) throw new Error(`A page with slug "/pages/${baseSlug}" already exists.`);

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.insert(cmsPages)
    .values({
      id,
      slug: baseSlug,
      title: input.title.trim(),
      excerpt: input.excerpt?.trim() || null,
      contentMarkdown: input.contentMarkdown,
      status: input.status ?? "published",
      showInFooter: input.showInFooter ?? true,
      sortOrder: input.sortOrder ?? 10,
      seoTitle: input.seoTitle?.trim() || `${input.title.trim()} — DRIP 4`,
      seoDescription: input.seoDescription?.trim() || input.excerpt?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return db.select().from(cmsPages).where(eq(cmsPages.id, id)).get()!;
}

export function updateCmsPage(
  id: string,
  patch: Partial<{
    title: string;
    slug: string;
    excerpt: string | null;
    contentMarkdown: string;
    status: "draft" | "published";
    showInFooter: boolean;
    sortOrder: number;
    seoTitle: string | null;
    seoDescription: string | null;
  }>,
) {
  const db = getDb();
  const existing = db.select().from(cmsPages).where(eq(cmsPages.id, id)).get();
  if (!existing) throw new Error("CMS page not found.");
  const now = new Date().toISOString();
  const nextSlug = patch.slug !== undefined ? slugify(patch.slug) || existing.slug : existing.slug;

  db.update(cmsPages)
    .set({
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      slug: nextSlug,
      excerpt: patch.excerpt !== undefined ? patch.excerpt?.trim() || null : existing.excerpt,
      contentMarkdown:
        patch.contentMarkdown !== undefined ? patch.contentMarkdown : existing.contentMarkdown,
      status: patch.status ?? existing.status,
      showInFooter: patch.showInFooter ?? existing.showInFooter,
      sortOrder: patch.sortOrder ?? existing.sortOrder,
      seoTitle: patch.seoTitle !== undefined ? patch.seoTitle : existing.seoTitle,
      seoDescription:
        patch.seoDescription !== undefined ? patch.seoDescription : existing.seoDescription,
      updatedAt: now,
    })
    .where(eq(cmsPages.id, id))
    .run();

  if (nextSlug !== existing.slug) {
    recordSlugRedirect(`/pages/${existing.slug}`, `/pages/${nextSlug}`);
  }

  return db.select().from(cmsPages).where(eq(cmsPages.id, id)).get()!;
}

export function deleteCmsPage(id: string) {
  const db = getDb();
  const existing = db.select().from(cmsPages).where(eq(cmsPages.id, id)).get();
  if (!existing) throw new Error("CMS page not found.");
  db.delete(cmsPages).where(eq(cmsPages.id, id)).run();
}
