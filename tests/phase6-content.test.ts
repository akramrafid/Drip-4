import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDbForTests, getDb } from "@/db";
import { productMedia } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { DRIP4_CATALOG } from "@/lib/catalog";
import {
  createBlogPost,
  deleteBlogPost,
  getPublishedPostBySlug,
  listAllPostsAdmin,
  listPublishedPosts,
  updateBlogPost,
} from "@/lib/domain/blog-service";
import { getStoreSettingsMap } from "@/lib/domain/catalog-service";
import { listAllCmsPages } from "@/lib/domain/cms-service";
import { findRedirectForPath } from "@/lib/domain/redirects-service";
import { buildArticleJsonLd } from "@/lib/seo/structured-data";
import sitemap from "@/app/sitemap";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-phase6-"));
const dbPath = path.join(tmpDir, "test.db");

const BLOCKED_LOOKBOOK = [
  "/lookbook/bredrin-hoodie-side.jpeg",
  "/lookbook/adrenaline-duo-hanger.jpeg",
  "/lookbook/chocolate-hoodie-side.jpeg",
];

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

describe("Phase 6 — Clean Photos, Honest Copy & Blog CMS", () => {
  it("6.1: removes all 3 marked/watermarked lookbook photos from catalog and DB product_media", () => {
    const catalogUrls = DRIP4_CATALOG.flatMap((p) => (p.gallery ?? []).map((g) => g.src));
    for (const bad of BLOCKED_LOOKBOOK) {
      expect(catalogUrls).not.toContain(bad);
    }

    const dbUrls = getDb().select({ url: productMedia.url }).from(productMedia).all().map((r) => r.url);
    for (const bad of BLOCKED_LOOKBOOK) {
      expect(dbUrls).not.toContain(bad);
    }
  });

  it("6.2 & 6.6: removes made-up contact placeholders and tech jargon from settings and CMS pages", () => {
    const settings = getStoreSettingsMap();
    const settingsBlob = JSON.stringify(settings);
    expect(settingsBlob).not.toContain("1700-000000");
    expect(settingsBlob).not.toContain("support@drip4.store");

    const pages = listAllCmsPages();
    const pagesBlob = JSON.stringify(pages);
    expect(pagesBlob).not.toContain("1700-000000");
    expect(pagesBlob).not.toContain("support@drip4.store");
    expect(pagesBlob).not.toContain("salted scrypt");
    expect(pagesBlob).not.toContain("deducted atomically");
  });

  it("6.7: manages blog posts, keeps post #8 as draft, auto-records 308 redirect on slug rename, and exposes published posts in sitemap & Article JSON-LD", async () => {
    const published = listPublishedPosts();
    const allAdmin = listAllPostsAdmin();
    expect(published.length).toBe(7);
    expect(allAdmin.length).toBe(8);

    // Post #8 stays draft until real studio photos are supplied
    expect(getPublishedPostBySlug("how-we-make-a-drop-from-sketch-to-parcel")).toBeNull();

    // Published posts appear in sitemap; draft posts do not
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain("https://drip4.store/blog");
    expect(urls).toContain("https://drip4.store/blog/how-to-find-your-hoodie-size-with-a-tape-measure");
    expect(urls).not.toContain("https://drip4.store/blog/how-we-make-a-drop-from-sketch-to-parcel");

    // CRUD + automatic 308 redirect on slug change
    const created = createBlogPost({
      title: "Test Winter Care Guide",
      slug: "test-winter-care",
      excerpt: "Quick winter care tips.",
      contentMarkdown: "1. Wash cold\n2. Dry flat\n\n| Step | Tip |\n|---|---|\n| Wash | Cold |",
      status: "published",
    });
    expect(getPublishedPostBySlug("test-winter-care")?.title).toBe("Test Winter Care Guide");

    updateBlogPost(created.id, { slug: "test-winter-care-v2" });
    expect(findRedirectForPath("/blog/test-winter-care")).toEqual({
      toPath: "/blog/test-winter-care-v2",
      statusCode: 308,
    });

    const ld = buildArticleJsonLd({
      slug: "test-winter-care-v2",
      title: created.title,
      description: created.excerpt ?? created.title,
      authorName: created.authorName,
      coverImage: created.coverImage,
      publishedAt: created.publishedAt,
      updatedAt: created.updatedAt,
    });
    expect(ld["@graph"].map((n) => n["@type"])).toEqual(["Article", "BreadcrumbList"]);

    deleteBlogPost(created.id);
    expect(getPublishedPostBySlug("test-winter-care-v2")).toBeNull();
  });
});
