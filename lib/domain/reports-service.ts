import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb, getSqlite } from "@/db";
import {
  categories,
  orderItems,
  orders,
  products,
  productVariants,
  refunds,
  stockMovements,
} from "@/db/schema";
import { ensureSeededOnce, listAdminProducts, slugify } from "./catalog-service";
import {
  getDhakaDayKey,
  getDhakaEndOfDayIso,
  getDhakaStartOfDayIso,
  shiftDhakaDayKey,
} from "./dates";

export interface AnalyticsReport {
  range: { from: string; to: string };
  summary: {
    orderCount: number;
    completedCount: number;
    cancelledCount: number;
    grossSalesMinor: number;
    discountsMinor: number;
    giftCardsMinor: number;
    loyaltyDiscountsMinor: number;
    shippingCollectedMinor: number;
    taxCollectedMinor: number;
    refundsMinor: number;
    netRevenueMinor: number;
    paidRevenueMinor: number;
    averageOrderValueMinor: number;
    uniqueCustomers: number;
    repeatCustomers: number;
  };
  dailySeries: { date: string; orders: number; grossMinor: number; netMinor: number }[];
  topProducts: { name: string; sku: string; units: number; revenueMinor: number }[];
  categoryBreakdown: { category: string; units: number; revenueMinor: number }[];
  couponImpact: { code: string; redemptions: number; discountMinor: number }[];
  paymentBreakdown: { method: string; orders: number; totalMinor: number }[];
}

export function buildAnalyticsReport(params?: {
  from?: string;
  to?: string;
  now?: Date;
}): AnalyticsReport {
  ensureSeededOnce();
  const db = getDb();

  const refNow = params?.now ?? new Date();
  const toDayKey =
    params?.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to.trim())
      ? params.to.trim()
      : params?.to
        ? getDhakaDayKey(params.to)
        : getDhakaDayKey(refNow);
  const fromDayKey =
    params?.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from.trim())
      ? params.from.trim()
      : params?.from
        ? getDhakaDayKey(params.from)
        : shiftDhakaDayKey(toDayKey, -30);

  const fromIso =
    params?.from && params.from.length > 10
      ? new Date(params.from).toISOString()
      : getDhakaStartOfDayIso(fromDayKey);
  const toIso =
    params?.to && params.to.length > 10
      ? new Date(params.to).toISOString()
      : getDhakaEndOfDayIso(toDayKey);

  const allOrders = db
    .select()
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .all()
    .filter((o) => o.createdAt >= fromIso && o.createdAt <= toIso);

  const validOrders = allOrders.filter((o) => o.status !== "cancelled" && o.status !== "failed");
  const allRefunds = db
    .select()
    .from(refunds)
    .all()
    .filter((r) => r.createdAt >= fromIso && r.createdAt <= toIso);

  const grossSalesMinor = validOrders.reduce((s, o) => s + o.subtotalMinor, 0);
  const discountsMinor = validOrders.reduce((s, o) => s + o.discountMinor, 0);
  const loyaltyDiscountsMinor = validOrders.reduce((s, o) => s + o.loyaltyDiscountMinor, 0);
  const giftCardsMinor = validOrders.reduce((s, o) => s + o.giftCardMinor, 0);
  const shippingCollectedMinor = validOrders.reduce((s, o) => s + o.shippingMinor, 0);
  const taxCollectedMinor = validOrders.reduce((s, o) => s + o.taxMinor, 0);
  const orderTotalsSum = validOrders.reduce((s, o) => s + o.totalMinor, 0);

  const refundsMinor = allRefunds.reduce((s, r) => s + r.amountMinor, 0);
  const netRevenueMinor = Math.max(0, orderTotalsSum - refundsMinor);
  const paidRevenueMinor = validOrders
    .filter((o) => o.paymentStatus === "paid" || o.paymentStatus === "partially_refunded")
    .reduce((s, o) => s + Math.max(0, o.totalMinor - o.refundedMinor), 0);
  const averageOrderValueMinor =
    validOrders.length > 0 ? Math.round(orderTotalsSum / validOrders.length) : 0;

  // Customer repeat rate in range
  const ordersPerEmail = new Map<string, number>();
  for (const o of validOrders) {
    const key = o.customerEmail.toLowerCase();
    ordersPerEmail.set(key, (ordersPerEmail.get(key) ?? 0) + 1);
  }
  const uniqueCustomers = ordersPerEmail.size;
  let repeatCustomers = 0;
  for (const count of ordersPerEmail.values()) {
    if (count > 1) repeatCustomers += 1;
  }

  // Daily series grouped in Asia/Dhaka calendar days
  const dailyMap = new Map<string, { orders: number; grossMinor: number; netMinor: number }>();
  for (const o of validOrders) {
    const day = getDhakaDayKey(o.createdAt);
    const cur = dailyMap.get(day) ?? { orders: 0, grossMinor: 0, netMinor: 0 };
    cur.orders += 1;
    cur.grossMinor += o.subtotalMinor;
    cur.netMinor += Math.max(0, o.totalMinor - o.refundedMinor);
    dailyMap.set(day, cur);
  }
  const dailySeries = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({ date, ...val }));

  // Product & Category breakdown
  const validOrderIds = new Set(validOrders.map((o) => o.id));
  const items = db
    .select()
    .from(orderItems)
    .all()
    .filter((i) => validOrderIds.has(i.orderId));

  const allProds = db.select().from(products).all();
  const allCats = db.select().from(categories).all();
  const catNameById = new Map(allCats.map((c) => [c.id, c.name]));
  const catNameByProdId = new Map(
    allProds.map((p) => [p.id, catNameById.get(p.categoryId) ?? "Uncategorized"]),
  );

  const prodStats = new Map<string, { name: string; sku: string; units: number; revenueMinor: number }>();
  const catStats = new Map<string, { units: number; revenueMinor: number }>();

  for (const item of items) {
    const pKey = item.productNameSnapshot;
    const pCur = prodStats.get(pKey) ?? {
      name: item.productNameSnapshot,
      sku: item.skuSnapshot,
      units: 0,
      revenueMinor: 0,
    };
    pCur.units += item.quantity;
    pCur.revenueMinor += item.lineTotalMinor;
    prodStats.set(pKey, pCur);

    const catName = (item.productId && catNameByProdId.get(item.productId)) || "Collection";
    const cCur = catStats.get(catName) ?? { units: 0, revenueMinor: 0 };
    cCur.units += item.quantity;
    cCur.revenueMinor += item.lineTotalMinor;
    catStats.set(catName, cCur);
  }

  const topProducts = [...prodStats.values()]
    .sort((a, b) => b.revenueMinor - a.revenueMinor)
    .slice(0, 12);

  const categoryBreakdown = [...catStats.entries()]
    .map(([category, val]) => ({ category, ...val }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor);

  // Coupon impact
  const couponMap = new Map<string, { redemptions: number; discountMinor: number }>();
  for (const o of validOrders) {
    if (!o.couponCode) continue;
    const cur = couponMap.get(o.couponCode) ?? { redemptions: 0, discountMinor: 0 };
    cur.redemptions += 1;
    cur.discountMinor += o.discountMinor;
    couponMap.set(o.couponCode, cur);
  }
  const couponImpact = [...couponMap.entries()]
    .map(([code, val]) => ({ code, ...val }))
    .sort((a, b) => b.discountMinor - a.discountMinor);

  // Payment breakdown
  const payMap = new Map<string, { orders: number; totalMinor: number }>();
  for (const o of validOrders) {
    const cur = payMap.get(o.paymentMethodName) ?? { orders: 0, totalMinor: 0 };
    cur.orders += 1;
    cur.totalMinor += o.totalMinor;
    payMap.set(o.paymentMethodName, cur);
  }
  const paymentBreakdown = [...payMap.entries()]
    .map(([method, val]) => ({ method, ...val }))
    .sort((a, b) => b.totalMinor - a.totalMinor);

  return {
    range: { from: fromDayKey, to: toDayKey },
    summary: {
      orderCount: allOrders.length,
      completedCount: allOrders.filter((o) => o.status === "completed").length,
      cancelledCount: allOrders.filter((o) => o.status === "cancelled").length,
      grossSalesMinor,
      discountsMinor,
      giftCardsMinor,
      loyaltyDiscountsMinor,
      shippingCollectedMinor,
      taxCollectedMinor,
      refundsMinor,
      netRevenueMinor,
      paidRevenueMinor,
      averageOrderValueMinor,
      uniqueCustomers,
      repeatCustomers,
    },
    dailySeries,
    topProducts,
    categoryBreakdown,
    couponImpact,
    paymentBreakdown,
  };
}

// --- RFC 4180 CSV Helpers ---

export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (csvText[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export function exportOrdersCsv(params?: { from?: string; to?: string }): string {
  const db = getDb();
  let rows = db.select().from(orders).orderBy(desc(orders.createdAt)).all();
  if (params?.from) {
    const fromIso =
      params.from.length <= 10
        ? getDhakaStartOfDayIso(params.from.trim())
        : new Date(params.from).toISOString();
    rows = rows.filter((o) => o.createdAt >= fromIso);
  }
  if (params?.to) {
    const toIso =
      params.to.length <= 10
        ? getDhakaEndOfDayIso(params.to.trim())
        : new Date(params.to).toISOString();
    rows = rows.filter((o) => o.createdAt <= toIso);
  }

  return buildCsv(
    [
      "order_number",
      "created_at",
      "customer_name",
      "customer_email",
      "customer_phone",
      "status",
      "payment_status",
      "fulfillment_status",
      "payment_method",
      "shipping_method",
      "coupon_code",
      "subtotal_bdt",
      "discount_bdt",
      "shipping_bdt",
      "tax_bdt",
      "refunded_bdt",
      "total_bdt",
    ],
    rows.map((o) => [
      o.orderNumber,
      o.createdAt,
      o.customerName,
      o.customerEmail,
      o.customerPhone,
      o.status,
      o.paymentStatus,
      o.fulfillmentStatus,
      o.paymentMethodName,
      o.shippingMethodName,
      o.couponCode ?? "",
      (o.subtotalMinor / 100).toFixed(2),
      (o.discountMinor / 100).toFixed(2),
      (o.shippingMinor / 100).toFixed(2),
      (o.taxMinor / 100).toFixed(2),
      (o.refundedMinor / 100).toFixed(2),
      (o.totalMinor / 100).toFixed(2),
    ]),
  );
}

export function exportProductsCsv(): string {
  const prods = listAdminProducts();
  const rows: unknown[][] = [];
  for (const p of prods) {
    for (const v of p.variants) {
      rows.push([
        p.slug,
        p.name,
        p.categorySlug,
        p.status,
        (p.basePriceMinor / 100).toFixed(2),
        p.salePriceMinor ? (p.salePriceMinor / 100).toFixed(2) : "",
        v.sku,
        v.size,
        v.color,
        v.stockQuantity,
        v.lowStockThreshold,
      ]);
    }
  }
  return buildCsv(
    [
      "slug",
      "name",
      "category_slug",
      "status",
      "base_price_bdt",
      "sale_price_bdt",
      "sku",
      "size",
      "color",
      "stock_quantity",
      "low_stock_threshold",
    ],
    rows,
  );
}

/**
 * Bulk imports or updates products & variant stock from CSV rows transactionally.
 */
export function importProductsCsv(csvText: string, actorUserId: string) {
  const parsed = parseCsv(csvText);
  if (parsed.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }
  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  const skuCol = idx("sku");
  const nameCol = idx("name");
  const stockCol = idx("stock_quantity");
  const priceCol = idx("base_price_bdt");
  if (skuCol === -1 || (stockCol === -1 && priceCol === -1 && nameCol === -1)) {
    throw new Error(
      "CSV must include at least 'sku' and one of 'stock_quantity', 'base_price_bdt', or 'name'.",
    );
  }

  const sqlite = getSqlite();
  const db = getDb();
  const now = new Date().toISOString();

  let updatedVariants = 0;
  let createdProducts = 0;
  const errors: string[] = [];

  sqlite.transaction(() => {
    const defaultCat = db.select().from(categories).limit(1).get();
    if (!defaultCat) throw new Error("No categories exist yet.");

    for (let r = 1; r < parsed.length; r++) {
      const row = parsed[r];
      const sku = (row[skuCol] ?? "").trim();
      if (!sku) {
        errors.push(`Row ${r + 1}: missing SKU.`);
        continue;
      }

      const existingVar = db
        .select()
        .from(productVariants)
        .where(eq(productVariants.sku, sku))
        .get();

      const rawStock = stockCol >= 0 ? row[stockCol]?.trim() : "";
      const rawPrice = priceCol >= 0 ? row[priceCol]?.trim() : "";
      const rawSale = idx("sale_price_bdt") >= 0 ? row[idx("sale_price_bdt")]?.trim() : "";

      if (existingVar) {
        if (rawStock !== "") {
          const nextStock = Math.max(0, Math.round(Number(rawStock)));
          if (!Number.isFinite(nextStock)) {
            errors.push(`Row ${r + 1}: invalid stock_quantity "${rawStock}".`);
            continue;
          }
          const delta = nextStock - existingVar.stockQuantity;
          db.update(productVariants)
            .set({ stockQuantity: nextStock, updatedAt: now })
            .where(eq(productVariants.id, existingVar.id))
            .run();
          if (delta !== 0) {
            db.insert(stockMovements)
              .values({
                id: crypto.randomUUID(),
                variantId: existingVar.id,
                delta,
                balanceAfter: nextStock,
                reason: "csv_import",
                referenceType: "csv",
                referenceId: null,
                note: "Bulk CSV stock import",
                actorUserId,
                createdAt: now,
              })
              .run();
          }
        }
        if (rawPrice !== "") {
          const priceMinor = Math.round(Number(rawPrice) * 100);
          const saleMinor = rawSale ? Math.round(Number(rawSale) * 100) : null;
          if (Number.isFinite(priceMinor) && priceMinor >= 100) {
            db.update(products)
              .set({
                basePriceMinor: priceMinor,
                ...(idx("sale_price_bdt") >= 0 ? { salePriceMinor: saleMinor } : {}),
                updatedAt: now,
              })
              .where(eq(products.id, existingVar.productId))
              .run();
          }
        }
        updatedVariants += 1;
      } else if (nameCol >= 0 && row[nameCol]?.trim()) {
        const prodName = row[nameCol].trim();
        const slugVal =
          (idx("slug") >= 0 && row[idx("slug")]?.trim()) || slugify(prodName) || `piece-${r}`;
        const catSlug = idx("category_slug") >= 0 ? row[idx("category_slug")]?.trim() : "";
        const matchedCat = catSlug
          ? db.select().from(categories).where(eq(categories.slug, catSlug)).get()
          : null;

        let prod = db.select().from(products).where(eq(products.slug, slugVal)).get();
        if (!prod) {
          const basePriceMinor = Math.max(100, Math.round(Number(rawPrice || "999") * 100));
          const prodId = `prod_${crypto.randomUUID().slice(0, 12)}`;
          db.insert(products)
            .values({
              id: prodId,
              slug: slugVal,
              name: prodName,
              categoryId: matchedCat?.id ?? defaultCat.id,
              garmentKind: "tee",
              colorHex: "#141415",
              status: "published",
              featured: false,
              showOnRail: false,
              sortOrder: 99,
              basePriceMinor,
              salePriceMinor: rawSale ? Math.round(Number(rawSale) * 100) : null,
              detailsJson: "[]",
              createdAt: now,
              updatedAt: now,
            })
            .run();
          prod = db.select().from(products).where(eq(products.id, prodId)).get()!;
          createdProducts += 1;
        }

        const size = (idx("size") >= 0 && row[idx("size")]?.trim()) || "L";
        const color = (idx("color") >= 0 && row[idx("color")]?.trim()) || "Standard";
        const qty = Math.max(0, Math.round(Number(rawStock || "0")));
        const varId = crypto.randomUUID();
        db.insert(productVariants)
          .values({
            id: varId,
            productId: prod.id,
            sku,
            size,
            color,
            priceMinor: null,
            stockQuantity: qty,
            lowStockThreshold: 4,
            allowBackorder: false,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        if (qty > 0) {
          db.insert(stockMovements)
            .values({
              id: crypto.randomUUID(),
              variantId: varId,
              delta: qty,
              balanceAfter: qty,
              reason: "csv_import",
              referenceType: "csv",
              referenceId: prod.id,
              note: "Imported via CSV",
              actorUserId,
              createdAt: now,
            })
            .run();
        }
        updatedVariants += 1;
      } else {
        errors.push(`Row ${r + 1}: SKU "${sku}" not found and no product name provided to create.`);
      }
    }
  }).immediate();

  return { updatedVariants, createdProducts, errors };
}
