import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { posts } from "@/db/schema";
import { ensureSeededOnce, slugify } from "./catalog-service";
import { recordSlugRedirect } from "./redirects-service";

export interface HydratedBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  contentMarkdown: string;
  coverImage: string | null;
  coverAlt: string | null;
  authorName: string;
  categorySlug: string | null;
  relatedProductSlugs: string[];
  status: "draft" | "published";
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function hydratePost(row: typeof posts.$inferSelect): HydratedBlogPost {
  let relatedProductSlugs: string[] = [];
  try {
    const parsed = JSON.parse(row.relatedProductSlugsJson);
    if (Array.isArray(parsed)) {
      relatedProductSlugs = parsed.map(String).filter(Boolean);
    }
  } catch {
    relatedProductSlugs = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    contentMarkdown: row.contentMarkdown,
    coverImage: row.coverImage,
    coverAlt: row.coverAlt,
    authorName: row.authorName,
    categorySlug: row.categorySlug,
    relatedProductSlugs,
    status: row.status,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listPublishedPosts(): HydratedBlogPost[] {
  ensureSeededOnce();
  const db = getDb();
  const rows = db
    .select()
    .from(posts)
    .where(eq(posts.status, "published"))
    .orderBy(desc(posts.publishedAt), desc(posts.createdAt))
    .all();
  return rows.map(hydratePost);
}

export function getPublishedPostBySlug(slug: string): HydratedBlogPost | null {
  ensureSeededOnce();
  const db = getDb();
  const row = db.select().from(posts).where(eq(posts.slug, slug)).get();
  if (!row || row.status !== "published") return null;
  return hydratePost(row);
}

export function listAllPostsAdmin(): HydratedBlogPost[] {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(posts)
    .orderBy(desc(posts.updatedAt), desc(posts.createdAt))
    .all()
    .map(hydratePost);
}

export function createBlogPost(input: {
  title: string;
  slug?: string;
  excerpt?: string | null;
  contentMarkdown: string;
  coverImage?: string | null;
  coverAlt?: string | null;
  authorName?: string;
  categorySlug?: string | null;
  relatedProductSlugs?: string[];
  status?: "draft" | "published";
  seoTitle?: string | null;
  seoDescription?: string | null;
}): HydratedBlogPost {
  const db = getDb();
  const baseSlug = slugify(input.slug || input.title) || `post-${Date.now()}`;
  const dup = db.select({ id: posts.id }).from(posts).where(eq(posts.slug, baseSlug)).get();
  if (dup) throw new Error(`A blog post with slug "/blog/${baseSlug}" already exists.`);

  const now = new Date().toISOString();
  const status = input.status ?? "draft";
  const id = `post_${crypto.randomUUID().slice(0, 12)}`;

  db.insert(posts)
    .values({
      id,
      slug: baseSlug,
      title: input.title.trim(),
      excerpt: input.excerpt?.trim() || null,
      contentMarkdown: input.contentMarkdown,
      coverImage: input.coverImage?.trim() || null,
      coverAlt: input.coverAlt?.trim() || null,
      authorName: input.authorName?.trim() || "DRIP 4 Studio",
      categorySlug: input.categorySlug?.trim() || null,
      relatedProductSlugsJson: JSON.stringify(input.relatedProductSlugs ?? []),
      status,
      seoTitle: input.seoTitle?.trim() || null,
      seoDescription: input.seoDescription?.trim() || null,
      publishedAt: status === "published" ? now : null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return hydratePost(db.select().from(posts).where(eq(posts.id, id)).get()!);
}

export function updateBlogPost(
  id: string,
  patch: Partial<{
    title: string;
    slug: string;
    excerpt: string | null;
    contentMarkdown: string;
    coverImage: string | null;
    coverAlt: string | null;
    authorName: string;
    categorySlug: string | null;
    relatedProductSlugs: string[];
    status: "draft" | "published";
    seoTitle: string | null;
    seoDescription: string | null;
  }>,
): HydratedBlogPost {
  const db = getDb();
  const existing = db.select().from(posts).where(eq(posts.id, id)).get();
  if (!existing) throw new Error("Blog post not found.");

  const now = new Date().toISOString();
  const nextSlug = patch.slug !== undefined ? slugify(patch.slug) || existing.slug : existing.slug;
  const nextStatus = patch.status ?? existing.status;
  const publishedAt =
    nextStatus === "published"
      ? existing.publishedAt ?? now
      : existing.publishedAt;

  db.update(posts)
    .set({
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      slug: nextSlug,
      excerpt: patch.excerpt !== undefined ? patch.excerpt?.trim() || null : existing.excerpt,
      contentMarkdown:
        patch.contentMarkdown !== undefined ? patch.contentMarkdown : existing.contentMarkdown,
      coverImage:
        patch.coverImage !== undefined ? patch.coverImage?.trim() || null : existing.coverImage,
      coverAlt: patch.coverAlt !== undefined ? patch.coverAlt?.trim() || null : existing.coverAlt,
      authorName: patch.authorName !== undefined ? patch.authorName.trim() : existing.authorName,
      categorySlug:
        patch.categorySlug !== undefined
          ? patch.categorySlug?.trim() || null
          : existing.categorySlug,
      relatedProductSlugsJson:
        patch.relatedProductSlugs !== undefined
          ? JSON.stringify(patch.relatedProductSlugs)
          : existing.relatedProductSlugsJson,
      status: nextStatus,
      seoTitle: patch.seoTitle !== undefined ? patch.seoTitle?.trim() || null : existing.seoTitle,
      seoDescription:
        patch.seoDescription !== undefined
          ? patch.seoDescription?.trim() || null
          : existing.seoDescription,
      publishedAt,
      updatedAt: now,
    })
    .where(eq(posts.id, id))
    .run();

  if (nextSlug !== existing.slug) {
    recordSlugRedirect(`/blog/${existing.slug}`, `/blog/${nextSlug}`);
  }

  return hydratePost(db.select().from(posts).where(eq(posts.id, id)).get()!);
}

export function deleteBlogPost(id: string): void {
  const db = getDb();
  const existing = db.select().from(posts).where(eq(posts.id, id)).get();
  if (!existing) throw new Error("Blog post not found.");
  db.delete(posts).where(eq(posts.id, id)).run();
}
