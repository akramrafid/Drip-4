import type { MetadataRoute } from "next";
import { listPublishedPosts } from "@/lib/domain/blog-service";
import { listAllCategories, listPublishedProducts } from "@/lib/domain/catalog-service";
import { listAllPublishedCmsPages } from "@/lib/domain/cms-service";
import { getSiteUrl } from "@/lib/seo/metadata";

/**
 * Task 5.4: Include only indexable 200 self-canonical URLs with real lastModified timestamps.
 * Excludes /orders/track and all noindex utility routes.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();
  const products = listPublishedProducts();
  const categories = listAllCategories().filter((c) => c.isVisible);
  const pages = listAllPublishedCmsPages();
  const blogPosts = listPublishedPosts();

  const latestProductUpdate = products.reduce<Date | undefined>((latest, p) => {
    const d = p.updatedAt ? new Date(p.updatedAt) : undefined;
    if (!d || Number.isNaN(d.getTime())) return latest;
    return !latest || d > latest ? d : latest;
  }, undefined);

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: latestProductUpdate,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/shop`,
      lastModified: latestProductUpdate,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/size-guide`,
      lastModified: latestProductUpdate,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: latestProductUpdate,
      changeFrequency: "weekly",
      priority: 0.7,
    },
  ];

  const categoryEntries: MetadataRoute.Sitemap = categories.map((cat) => {
    const catLast = products
      .filter((p) => p.categoryId === cat.id)
      .reduce<Date | undefined>(
        (latest, p) => {
          const d = p.updatedAt ? new Date(p.updatedAt) : undefined;
          if (!d || Number.isNaN(d.getTime())) return latest;
          return !latest || d > latest ? d : latest;
        },
        cat.updatedAt ? new Date(cat.updatedAt) : undefined,
      );
    return {
      url: `${baseUrl}/shop/${cat.slug}`,
      lastModified: catLast,
      changeFrequency: "weekly",
      priority: 0.85,
    };
  });

  const productEntries: MetadataRoute.Sitemap = products.map((p) => ({
    url: `${baseUrl}/products/${p.slug}`,
    lastModified: p.updatedAt ? new Date(p.updatedAt) : undefined,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const cmsEntries: MetadataRoute.Sitemap = pages.map((pg) => ({
    url: `${baseUrl}/pages/${pg.slug}`,
    lastModified: pg.updatedAt ? new Date(pg.updatedAt) : undefined,
    changeFrequency: "monthly",
    priority: 0.5,
  }));

  const blogEntries: MetadataRoute.Sitemap = blogPosts.map((post) => ({
    url: `${baseUrl}/blog/${post.slug}`,
    lastModified: post.updatedAt ? new Date(post.updatedAt) : undefined,
    changeFrequency: "monthly",
    priority: 0.65,
  }));

  return [...staticEntries, ...categoryEntries, ...productEntries, ...cmsEntries, ...blogEntries];
}
