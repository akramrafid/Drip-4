import { desc } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  orderItems,
  orders,
  products,
  productVariants,
  users,
} from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { handleApiError, requirePermission } from "@/lib/http/request";

export async function GET() {
  await connection();
  try {
    await requirePermission("admin:access");
    ensureSeededOnce();
    const db = getDb();

    const allOrders = db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .all();
    const allItems = db.select().from(orderItems).all();
    const allProducts = db.select().from(products).all();
    const allVariants = db.select().from(productVariants).all();
    const allUsers = db.select().from(users).all();

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const validSalesOrders = allOrders.filter(
      (o) => o.status !== "cancelled" && o.status !== "failed" && o.status !== "refunded",
    );

    const todaySalesMinor = validSalesOrders
      .filter((o) => o.createdAt.startsWith(todayPrefix))
      .reduce((sum, o) => sum + o.totalMinor, 0);

    const grossSalesMinor = validSalesOrders.reduce((sum, o) => sum + o.totalMinor, 0);
    const paidRevenueMinor = allOrders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + o.totalMinor, 0);
    const averageOrderValueMinor =
      validSalesOrders.length > 0
        ? Math.round(grossSalesMinor / validSalesOrders.length)
        : 0;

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
    const lowStockVariants = allVariants
      .filter((v) => v.isActive && v.stockQuantity <= v.lowStockThreshold)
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

    const customerCount = allUsers.filter((u) => u.role === "customer").length;

    return NextResponse.json({
      kpis: {
        todaySalesMinor,
        grossSalesMinor,
        paidRevenueMinor,
        averageOrderValueMinor,
        publishedProducts: allProducts.filter((p) => p.status === "published").length,
        totalProducts: allProducts.length,
        totalCustomers: customerCount,
        lowStockCount: lowStockVariants.length,
        statusCounts,
      },
      lowStockVariants,
      topProducts,
      recentOrders,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
