import { connection, NextResponse } from "next/server";
import {
  getPublicStoreSettings,
  listAllCategories,
  listPublishedProducts,
  searchPublishedProductsCompact,
} from "@/lib/domain/catalog-service";

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const compact = searchParams.get("compact") === "1" || searchParams.get("compact") === "true";
  const limitParam = Number.parseInt(searchParams.get("limit") || "", 10);

  // Task 5.7: Slim live search for header search box (returns at most 8 compact items)
  if (compact) {
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 24) : 8;
    const results = searchPublishedProductsCompact(q, limit);
    return NextResponse.json({ products: results });
  }

  const category = searchParams.get("category")?.trim().toLowerCase() ?? "all";
  const sort = searchParams.get("sort")?.trim().toLowerCase() ?? "featured";
  const inStockOnly = searchParams.get("inStock") === "true";

  let items = listPublishedProducts();
  if (category && category !== "all") {
    items = items.filter((p) => p.categorySlug === category);
  }
  if (inStockOnly) {
    items = items.filter((p) => p.totalStock > 0);
  }
  if (q) {
    const needle = q.toLowerCase();
    items = items.filter((p) => {
      const hay = [
        p.name,
        p.categoryLabel,
        p.description ?? "",
        p.priceFormatted,
        ...p.details,
        ...p.variants.map((v) => `${v.sku} ${v.size}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }

  if (sort === "price_asc") {
    items = [...items].sort((a, b) => a.effectivePriceMinor - b.effectivePriceMinor);
  } else if (sort === "price_desc") {
    items = [...items].sort((a, b) => b.effectivePriceMinor - a.effectivePriceMinor);
  }

  if (Number.isFinite(limitParam) && limitParam > 0) {
    items = items.slice(0, Math.min(limitParam, 100));
  }

  const categories = listAllCategories().filter((c) => c.isVisible);
  const settings = getPublicStoreSettings();

  return NextResponse.json({
    products: items,
    categories,
    settings,
  });
}
