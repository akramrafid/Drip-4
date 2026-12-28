import { desc } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  auditLogs,
  categories,
  cmsPages,
  coupons,
  featureFlags,
  giftCards,
  notificationTemplates,
  orderItems,
  orders,
  paymentMethods,
  products,
  productVariants,
  returnRequests,
  reviews,
  shippingZones,
  stockMovements,
  stockReservations,
  users,
} from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { getEffectiveProductPriceMinor, getEffectiveVariantPriceMinor } from "@/lib/domain/pricing";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    await requirePermission("admin:access");
    ensureSeededOnce();
    const db = getDb();

    const now = new Date();
    const nowIso = now.toISOString();
    const todayPrefix = nowIso.slice(0, 10);

    const allOrders = db.select().from(orders).orderBy(desc(orders.createdAt)).all();
    const allItems = db.select().from(orderItems).all();
    const allProducts = db.select().from(products).all();
    const allCategories = db.select().from(categories).all();
    const allVariants = db.select().from(productVariants).all();
    const allUsers = db.select().from(users).all();
    const allReturns = db.select().from(returnRequests).all();
    const allReviews = db.select().from(reviews).all();
    const allReservations = db.select().from(stockReservations).all();
    const allPayments = db.select().from(paymentMethods).all();
    const allZones = db.select().from(shippingZones).all();
    const allPages = db.select().from(cmsPages).all();
    const allFlags = db.select().from(featureFlags).all();
    const allTemplates = db.select().from(notificationTemplates).all();
    const allCoupons = db.select().from(coupons).all();
    const allGiftCards = db.select().from(giftCards).all();
    const recentAudit = db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(10)
      .all();
    const recentMovements = db
      .select()
      .from(stockMovements)
      .orderBy(desc(stockMovements.createdAt))
      .limit(10)
      .all();

    const validSalesOrders = allOrders.filter(
      (o) => o.status !== "cancelled" && o.status !== "failed" && o.status !== "refunded",
    );

    const todaySalesMinor = validSalesOrders
      .filter((o) => o.createdAt.startsWith(todayPrefix))
      .reduce((sum, o) => sum + o.totalMinor, 0);

    const grossSalesMinor = validSalesOrders.reduce((sum, o) => sum + o.totalMinor, 0);
    const refundedMinor = allOrders.reduce((sum, o) => sum + (o.refundedMinor ?? 0), 0);
    const netRevenueMinor = Math.max(0, grossSalesMinor - refundedMinor);
    const paidRevenueMinor = allOrders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + o.totalMinor, 0);
    const averageOrderValueMinor =
      validSalesOrders.length > 0 ? Math.round(grossSalesMinor / validSalesOrders.length) : 0;

    const statusCounts = {
      total: allOrders.length,
      pending: allOrders.filter(
        (o) => o.status === "pending_payment" || o.status === "on_hold",
      ).length,
      processing: allOrders.filter((o) => o.status === "processing").length,
      completed: allOrders.filter((o) => o.status === "completed").length,
      cancelled: allOrders.filter((o) => o.status === "cancelled").length,
      refunded: allOrders.filter((o) => o.status === "refunded").length,
    };

    const prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const catMap = new Map(allCategories.map((c) => [c.id, c.name]));
    const variantMap = new Map(allVariants.map((v) => [v.id, v]));

    const activeVariants = allVariants.filter((v) => v.isActive);
    const totalStockUnits = activeVariants.reduce((sum, v) => sum + v.stockQuantity, 0);
    const inventoryRetailValueMinor = activeVariants.reduce((sum, v) => {
      const prod = prodMap.get(v.productId);
      if (!prod) return sum;
      const unitPrice = getEffectiveVariantPriceMinor(prod, v.priceMinor, now);
      return sum + unitPrice * v.stockQuantity;
    }, 0);

    const lowStockVariants = activeVariants
      .filter((v) => v.stockQuantity <= v.lowStockThreshold)
      .map((v) => ({
        variantId: v.id,
        sku: v.sku,
        size: v.size,
        stockQuantity: v.stockQuantity,
        lowStockThreshold: v.lowStockThreshold,
        productId: v.productId,
        productName: prodMap.get(v.productId)?.name ?? "Product",
      }))
      .sort((a, b) => a.stockQuantity - b.stockQuantity);

    // 30-day zero-filled calendar series from real orders
    const dayBuckets = new Map<
      string,
      { date: string; label: string; orders: number; grossMinor: number; netMinor: number }
    >();
    const formatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
    for (let offset = 29; offset >= 0; offset--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
      const key = d.toISOString().slice(0, 10);
      dayBuckets.set(key, {
        date: key,
        label: formatter.format(d),
        orders: 0,
        grossMinor: 0,
        netMinor: 0,
      });
    }
    for (const o of validSalesOrders) {
      const key = o.createdAt.slice(0, 10);
      const bucket = dayBuckets.get(key);
      if (!bucket) continue;
      bucket.orders += 1;
      bucket.grossMinor += o.totalMinor;
      bucket.netMinor += Math.max(0, o.totalMinor - (o.refundedMinor ?? 0));
    }
    const dailyTrend = [...dayBuckets.values()];

    const validOrderIds = new Set(validSalesOrders.map((o) => o.id));
    const salesByProduct = new Map<string, { name: string; units: number; revenueMinor: number }>();
    for (const item of allItems) {
      if (!validOrderIds.has(item.orderId)) continue;
      const key = item.productId || item.productNameSnapshot;
      const cur = salesByProduct.get(key) ?? {
        name: item.productNameSnapshot,
        units: 0,
        revenueMinor: 0,
      };
      cur.units += item.quantity;
      cur.revenueMinor += item.lineTotalMinor;
      salesByProduct.set(key, cur);
    }
    const topProducts = [...salesByProduct.values()]
      .sort((a, b) => b.revenueMinor - a.revenueMinor)
      .slice(0, 5);

    const recentOrders = allOrders.slice(0, 8).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      status: o.status,
      paymentStatus: o.paymentStatus,
      fulfillmentStatus: o.fulfillmentStatus,
      paymentMethodName: o.paymentMethodName,
      totalMinor: o.totalMinor,
      createdAt: o.createdAt,
    }));

    const catalogSnapshot = [...allProducts]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((p) => {
        const pVariants = allVariants
          .filter((v) => v.productId === p.id && v.isActive)
          .map((v) => ({
            id: v.id,
            size: v.size,
            sku: v.sku,
            stockQuantity: v.stockQuantity,
            lowStockThreshold: v.lowStockThreshold,
          }));
        const effectivePriceMinor = getEffectiveProductPriceMinor(p, now);
        const totalStock = pVariants.reduce((s, v) => s + v.stockQuantity, 0);
        const retailValueMinor = pVariants.reduce((s, v) => s + effectivePriceMinor * v.stockQuantity, 0);
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          categoryName: catMap.get(p.categoryId) ?? "Collection",
          status: p.status,
          showOnRail: p.showOnRail,
          frontImage: p.frontImage,
          effectivePriceMinor,
          basePriceMinor: p.basePriceMinor,
          totalStock,
          retailValueMinor,
          variants: pVariants,
        };
      });

    const openReturnsCount = allReturns.filter(
      (r) => r.status === "requested" || r.status === "approved" || r.status === "received",
    ).length;
    const pendingReviewsCount = allReviews.filter((r) => r.status === "pending").length;
    const activeReservationsCount = allReservations.filter((r) => r.expiresAt > nowIso).length;
    const customerCount = allUsers.filter((u) => u.role === "customer").length;
    const staffCount = allUsers.filter((u) => u.role !== "customer" && u.isActive).length;
    const activeCouponsCount = allCoupons.filter((c) => c.isActive).length;
    const activeGiftCardsBalanceMinor = allGiftCards
      .filter((gc) => gc.isActive)
      .reduce((sum, gc) => sum + gc.currentBalanceMinor, 0);

    const enabledPayments = allPayments.filter((pm) => pm.isEnabled);
    const activeZones = allZones.filter((z) => z.isActive);
    const publishedPages = allPages.filter((pg) => pg.status === "published");
    const enabledFlags = allFlags.filter((f) => f.enabled);
    const enabledTemplates = allTemplates.filter((t) => t.isEnabled);

    const recentActivity = [
      ...recentAudit.map((a) => ({
        id: `audit-${a.id}`,
        kind: "audit" as const,
        action: a.action,
        summary: a.summary,
        actor: a.actorEmail ?? "system",
        createdAt: a.createdAt,
      })),
      ...recentMovements.map((m) => {
        const v = variantMap.get(m.variantId);
        const prod = v ? prodMap.get(v.productId) : null;
        const deltaStr = m.delta > 0 ? `+${m.delta}` : String(m.delta);
        return {
          id: `stock-${m.id}`,
          kind: "stock" as const,
          action: `stock.${m.reason}`,
          summary: `${prod?.name ?? v?.sku ?? "Variant"} (${v?.size ?? "—"}) ${deltaStr} → ${m.balanceAfter} units${m.note ? ` · ${m.note}` : ""}`,
          actor: m.reason.replace(/_/g, " "),
          createdAt: m.createdAt,
        };
      }),
    ]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 10);

    return NextResponse.json({
      generatedAt: nowIso,
      kpis: {
        todaySalesMinor,
        grossSalesMinor,
        netRevenueMinor,
        refundedMinor,
        paidRevenueMinor,
        averageOrderValueMinor,
        publishedProducts: allProducts.filter((p) => p.status === "published").length,
        totalProducts: allProducts.length,
        totalCustomers: customerCount,
        lowStockCount: lowStockVariants.length,
        totalStockUnits,
        inventoryRetailValueMinor,
        activeVariantsCount: activeVariants.length,
        activeReservationsCount,
        openReturnsCount,
        pendingReviewsCount,
        activeCouponsCount,
        activeGiftCardsBalanceMinor,
        statusCounts,
      },
      dailyTrend,
      catalogSnapshot,
      storeReadiness: {
        enabledPaymentsCount: enabledPayments.length,
        totalPaymentsCount: allPayments.length,
        paymentNames: enabledPayments.map((p) => p.name),
        activeShippingZonesCount: activeZones.length,
        shippingZoneNames: activeZones.map((z) => z.name),
        publishedPagesCount: publishedPages.length,
        totalPagesCount: allPages.length,
        enabledFlagsCount: enabledFlags.length,
        totalFlagsCount: allFlags.length,
        enabledTemplatesCount: enabledTemplates.length,
        totalTemplatesCount: allTemplates.length,
        staffCount,
      },
      lowStockVariants,
      topProducts,
      recentOrders,
      recentActivity,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
