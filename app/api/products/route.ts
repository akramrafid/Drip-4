import { connection, NextResponse } from "next/server";
import {
  getPublicStoreSettings,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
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
      return hay.includes(q);
    });
  }

  if (sort === "price_asc") {
    items = [...items].sort((a, b) => a.effectivePriceMinor - b.effectivePriceMinor);
  } else if (sort === "price_desc") {
    items = [...items].sort((a, b) => b.effectivePriceMinor - a.effectivePriceMinor);
  }

  const categories = listAllCategories().filter((c) => c.isVisible);
  const settings = getPublicStoreSettings();

  return NextResponse.json({
    products: items,
    categories,
    settings,
  });
}
