import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/db";
import { sizeCharts } from "@/db/schema";
import {
  getMinPublishedPriceMinor,
  getPublishedProductBySlug,
  getVisibleCategoryBySlug,
  listFeaturedProducts,
  listPublishedProducts,
  listPublishedProductsByCategoryId,
  listPublishedProductsByStyleGroup,
  listRailProducts,
  listRelatedPublishedProducts,
} from "@/lib/domain/catalog-service";
import { getPublishedPostBySlug, listPublishedPosts } from "@/lib/domain/blog-service";
import { getPublishedCmsPageBySlug } from "@/lib/domain/cms-service";
import { getFeatureFlagsMap } from "@/lib/domain/feature-flags";
import {
  listApprovedProductReviews,
  listFeaturedApprovedReviews,
} from "@/lib/domain/reviews-service";
import { getStorefrontShellData } from "./shell-data";

export async function getCachedProductBySlug(slug: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getPublishedProductBySlug(slug);
}

export async function getCachedPublishedProducts() {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listPublishedProducts();
}

export async function getCachedRailProducts(limit = 12) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listRailProducts(limit);
}

export async function getCachedFeaturedProducts(limit = 6) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listFeaturedProducts(limit);
}

export async function getCachedCategoryBySlug(slug: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getVisibleCategoryBySlug(slug);
}

export async function getCachedProductsByCategoryId(categoryId: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listPublishedProductsByCategoryId(categoryId);
}

export async function getCachedColorSiblings(styleGroup: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listPublishedProductsByStyleGroup(styleGroup);
}

export async function getCachedRelatedProducts(
  excludeProductId: string,
  categoryId: string,
  limit = 4,
) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listRelatedPublishedProducts(excludeProductId, categoryId, limit);
}

export async function getCachedStorefrontShellData() {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getStorefrontShellData();
}

export async function getCachedCmsPageBySlug(slug: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getPublishedCmsPageBySlug(slug);
}

export async function getCachedApprovedProductReviews(productId: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listApprovedProductReviews(productId);
}

export async function getCachedFeaturedApprovedReviews(limit = 6) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listFeaturedApprovedReviews(limit);
}

export async function getCachedMinPublishedPriceMinor(categoryId?: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getMinPublishedPriceMinor(categoryId);
}

export async function getCachedFeatureFlagsMap() {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getFeatureFlagsMap();
}

export async function getCachedSizeCharts() {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getDb().select().from(sizeCharts).all();
}

export async function getCachedPublishedPosts() {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return listPublishedPosts();
}

export async function getCachedPostBySlug(slug: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getPublishedPostBySlug(slug);
}
