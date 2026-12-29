import { desc } from "drizzle-orm";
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
  type UserRole,
} from "@/db/schema";
import { ensureSeededOnce } from "./catalog-service";
import { getEffectiveProductPriceMinor, getEffectiveVariantPriceMinor } from "./pricing";
import { hasPermission } from "./rbac";

export function buildAdminOverviewForRole(role: UserRole) {
  ensureSeededOnce();
  const db = getDb();

  const canReports = hasPermission(role, "reports:read");
  const canOrders = hasPermission(role, "orders:read");
  const canCustomers = hasPermission(role, "customers:read");
  const canInventory =
    hasPermission(role, "inventory:read") || hasPermission(role, "products:read");
  const canStockMovements = hasPermission(role, "inventory:read");
  const canCoupons = hasPermission(role, "coupons:manage");
  const canReviews = hasPermission(role, "reviews:moderate");
  const canSettings = hasPermission(role, "settings:read");
  const canAudit = hasPermission(role, "audit:read");

  const now = new Date();
  const nowIso = now.toISOString();
  const todayPrefix = nowIso.slice(0, 10);

  const kpis: Record<string, unknown> = {};
  const payload: Record<string, unknown> = {
    generatedAt: nowIso,
    sections: {
      reports: canReports,
      orders: canOrders,
      customers: canCustomers,
      inventory: canInventory,
      reviews: canReviews,
      settings: canSettings,
      audit: canAudit,
    },
    kpis,
  };

  let allOrders: (typeof orders.$inferSelect)[] = [];
  if (canReports || canOrders) {
    allOrders = db.select().from(orders).orderBy(desc(orders.createdAt)).all();
  }

  if (canReports) {
    const allItems = db.select().from(orderItems).all();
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

    kpis.todaySalesMinor = todaySalesMinor;
    kpis.grossSalesMinor = grossSalesMinor;
    kpis.netRevenueMinor = netRevenueMinor;
    kpis.refundedMinor = refundedMinor;
    kpis.paidRevenueMinor = paidRevenueMinor;
    kpis.averageOrderValueMinor = averageOrderValueMinor;

    const dayBuckets = new Map<
      string,
      { date: string; label: string; orders: number; grossMinor: number; netMinor: number }
    >();
    const formatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
    for (let offset = 29; offset >= 0; offset--) {
      const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset),
      );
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
    payload.dailyTrend = [...dayBuckets.values()];

    const validOrderIds = new Set(validSalesOrders.map((o) => o.id));
    const salesByProduct = new Map<
      string,
      { name: string; units: number; revenueMinor: number }
    >();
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
    payload.topProducts = [...salesByProduct.values()]
      .sort((a, b) => b.revenueMinor - a.revenueMinor)
      .slice(0, 5);
  }

  if (canReports || canCoupons) {
    const allCoupons = db.select().from(coupons).all();
    const allGiftCards = db.select().from(giftCards).all();
    kpis.activeCouponsCount = allCoupons.filter((c) => c.isActive).length;
    kpis.activeGiftCardsBalanceMinor = allGiftCards
      .filter((gc) => gc.isActive)
      .reduce((sum, gc) => sum + gc.currentBalanceMinor, 0);
  }

  if (canOrders) {
    const allReturns = db.select().from(returnRequests).all();
    kpis.statusCounts = {
      total: allOrders.length,
      pending: allOrders.filter(
        (o) => o.status === "pending_payment" || o.status === "on_hold",
      ).length,
      processing: allOrders.filter((o) => o.status === "processing").length,
      completed: allOrders.filter((o) => o.status === "completed").length,
      cancelled: allOrders.filter((o) => o.status === "cancelled").length,
      refunded: allOrders.filter((o) => o.status === "refunded").length,
    };
    kpis.openReturnsCount = allReturns.filter(
      (r) => r.status === "requested" || r.status === "approved" || r.status === "received",
    ).length;
    payload.recentOrders = allOrders.slice(0, 8).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      ...(canCustomers ? { customerPhone: o.customerPhone } : {}),
      status: o.status,
      paymentStatus: o.paymentStatus,
      fulfillmentStatus: o.fulfillmentStatus,
      paymentMethodName: o.paymentMethodName,
      totalMinor: o.totalMinor,
      createdAt: o.createdAt,
    }));
  }

  let allUsers: (typeof users.$inferSelect)[] | null = null;
  if (canCustomers) {
    allUsers = db.select().from(users).all();
    kpis.totalCustomers = allUsers.filter((u) => u.role === "customer").length;
  }

  let prodMap = new Map<string, typeof products.$inferSelect>();
  let variantMap = new Map<string, typeof productVariants.$inferSelect>();
  if (canInventory) {
    const allProducts = db.select().from(products).all();
    const allCategories = db.select().from(categories).all();
    const allVariants = db.select().from(productVariants).all();
    const allReservations = db.select().from(stockReservations).all();

    prodMap = new Map(allProducts.map((p) => [p.id, p]));
    const catMap = new Map(allCategories.map((c) => [c.id, c.name]));
    variantMap = new Map(allVariants.map((v) => [v.id, v]));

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
        const retailValueMinor = pVariants.reduce(
          (s, v) => s + effectivePriceMinor * v.stockQuantity,
          0,
        );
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

    kpis.publishedProducts = allProducts.filter((p) => p.status === "published").length;
    kpis.totalProducts = allProducts.length;
    kpis.lowStockCount = lowStockVariants.length;
    kpis.totalStockUnits = totalStockUnits;
    kpis.inventoryRetailValueMinor = inventoryRetailValueMinor;
    kpis.activeVariantsCount = activeVariants.length;
    kpis.activeReservationsCount = allReservations.filter((r) => r.expiresAt > nowIso).length;

    payload.lowStockVariants = lowStockVariants;
    payload.catalogSnapshot = catalogSnapshot;
  }

  if (canReviews) {
    const allReviews = db.select().from(reviews).all();
    kpis.pendingReviewsCount = allReviews.filter((r) => r.status === "pending").length;
  }

  if (canSettings) {
    const allPayments = db.select().from(paymentMethods).all();
    const allZones = db.select().from(shippingZones).all();
    const allPages = db.select().from(cmsPages).all();
    const allFlags = db.select().from(featureFlags).all();
    const allTemplates = db.select().from(notificationTemplates).all();
    const usersList = allUsers ?? db.select().from(users).all();

    const enabledPayments = allPayments.filter((pm) => pm.isEnabled);
    const activeZones = allZones.filter((z) => z.isActive);
    const publishedPages = allPages.filter((pg) => pg.status === "published");
    const enabledFlags = allFlags.filter((f) => f.enabled);
    const enabledTemplates = allTemplates.filter((t) => t.isEnabled);

    payload.storeReadiness = {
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
      staffCount: usersList.filter((u) => u.role !== "customer" && u.isActive).length,
    };
  }

  const recentActivity: {
    id: string;
    kind: "audit" | "stock";
    action: string;
    summary: string;
    actor: string;
    createdAt: string;
  }[] = [];

  if (canAudit) {
    const recentAudit = db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(10)
      .all();
    for (const a of recentAudit) {
      recentActivity.push({
        id: `audit-${a.id}`,
        kind: "audit",
        action: a.action,
        summary: a.summary,
        actor: a.actorEmail ?? "system",
        createdAt: a.createdAt,
      });
    }
  }

  if (canStockMovements) {
    const recentMovements = db
      .select()
      .from(stockMovements)
      .orderBy(desc(stockMovements.createdAt))
      .limit(10)
      .all();
    for (const m of recentMovements) {
      const v = variantMap.get(m.variantId);
      const prod = v ? prodMap.get(v.productId) : null;
      const deltaStr = m.delta > 0 ? `+${m.delta}` : String(m.delta);
      recentActivity.push({
        id: `stock-${m.id}`,
        kind: "stock",
        action: `stock.${m.reason}`,
        summary: `${prod?.name ?? v?.sku ?? "Variant"} (${v?.size ?? "—"}) ${deltaStr} → ${m.balanceAfter} units${m.note ? ` · ${m.note}` : ""}`,
        actor: m.reason.replace(/_/g, " "),
        createdAt: m.createdAt,
      });
    }
  }

  payload.recentActivity = recentActivity
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 10);

  return payload;
}
