import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { categories, cmsPages, posts, products } from "@/db/schema";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";
import { findRedirectForPath } from "@/lib/domain/redirects-service";

const notFoundResponse = (request: NextRequest) =>
  NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });

function isVisibleCategory(slug: string): boolean {
  const row = getDb()
    .select({ visible: categories.isVisible })
    .from(categories)
    .where(eq(categories.slug, slug))
    .get();
  return Boolean(row?.visible);
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // 1. Check saved slug redirects first (Task 5.1)
  const savedRedirect = findRedirectForPath(pathname);
  if (savedRedirect) {
    const url = new URL(savedRedirect.toPath, request.url);
    return NextResponse.redirect(url, savedRedirect.statusCode || 308);
  }

  // 2. Old query category links: /shop?category=hoodies -> 308 /shop/hoodies (or /shop if unknown)
  if (pathname === "/shop" && searchParams.has("category")) {
    const slug = (searchParams.get("category") ?? "").trim().toLowerCase();
    const url = request.nextUrl.clone();
    url.searchParams.delete("category");
    url.pathname = slug && slug !== "all" && isVisibleCategory(slug) ? `/shop/${slug}` : "/shop";
    return NextResponse.redirect(url, 308);
  }

  // 3. Private order confirmation pages: return true HTTP 404 for missing/wrong access key (Task 3.9)
  const orderMatch = pathname.match(/^\/orders\/([^/]+)$/);
  if (orderMatch) {
    let orderNumber: string;
    try {
      orderNumber = decodeURIComponent(orderMatch[1]);
    } catch {
      return notFoundResponse(request);
    }
    if (orderNumber.toLowerCase() === "track") {
      return NextResponse.next();
    }
    const key = searchParams.get("key");
    const found = getOrderByNumberAndAccessKey(orderNumber, key);
    if (!found) {
      return notFoundResponse(request);
    }
    return NextResponse.next();
  }

  // 4. True HTTP 404 for unknown /shop/[category], /products/[slug], /pages/[slug], /blog/[slug] (Task 5.1 & 6.7)
  const slugMatch = pathname.match(/^\/(shop|products|pages|blog)\/([^/]+)$/);
  if (slugMatch) {
    let slug: string;
    try {
      slug = decodeURIComponent(slugMatch[2]);
    } catch {
      return notFoundResponse(request);
    }

    const db = getDb();
    let found = false;
    if (slugMatch[1] === "shop") {
      found = isVisibleCategory(slug);
    } else if (slugMatch[1] === "products") {
      const row = db
        .select({ status: products.status })
        .from(products)
        .where(eq(products.slug, slug))
        .get();
      found = row?.status === "published";
    } else if (slugMatch[1] === "pages") {
      const row = db
        .select({ status: cmsPages.status })
        .from(cmsPages)
        .where(eq(cmsPages.slug, slug))
        .get();
      found = row?.status === "published";
    } else if (slugMatch[1] === "blog") {
      const row = db
        .select({ status: posts.status })
        .from(posts)
        .where(eq(posts.slug, slug))
        .get();
      found = row?.status === "published";
    }

    if (!found) {
      return notFoundResponse(request);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/shop/:path*",
    "/products/:slug",
    "/pages/:slug",
    "/blog/:slug",
    "/orders/:orderNumber",
  ],
};
