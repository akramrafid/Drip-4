"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CreditCard,
  FileText,
  Package,
  Plug,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { AdminStatusPill } from "@/components/admin/admin-ui";
import {
  CB_BACK,
  CB_EXPO,
  CorbelCount,
  CorbelEqualiser,
  CorbelGauge,
  CorbelInfoDot,
  CorbelLand,
  CorbelMiniBars,
  CorbelMiniRing,
  CorbelRevenueLensChart,
  CorbelSpark,
  CorbelStockDonut,
} from "@/components/admin/corbel-primitives";
import { formatMoneyMinor } from "@/lib/domain/money";

export type OverviewTargetTab =
  | "products"
  | "inventory"
  | "orders"
  | "returns"
  | "promotions"
  | "reports"
  | "reviews"
  | "cms"
  | "customers"
  | "notifications"
  | "integrations"
  | "settings"
  | "staff";

export interface OverviewPayload {
  generatedAt: string;
  sections?: {
    reports: boolean;
    orders: boolean;
    customers: boolean;
    inventory: boolean;
    reviews: boolean;
    settings: boolean;
    audit: boolean;
  };
  kpis: {
    todaySalesMinor?: number;
    grossSalesMinor?: number;
    netRevenueMinor?: number;
    refundedMinor?: number;
    paidRevenueMinor?: number;
    averageOrderValueMinor?: number;
    publishedProducts?: number;
    totalProducts?: number;
    totalCustomers?: number;
    lowStockCount?: number;
    totalStockUnits?: number;
    inventoryRetailValueMinor?: number;
    activeVariantsCount?: number;
    activeReservationsCount?: number;
    openReturnsCount?: number;
    pendingReviewsCount?: number;
    activeCouponsCount?: number;
    activeGiftCardsBalanceMinor?: number;
    statusCounts?: {
      total: number;
      pending: number;
      processing: number;
      completed: number;
      cancelled: number;
      refunded: number;
    };
  };
  dailyTrend?: {
    date: string;
    label: string;
    orders: number;
    grossMinor: number;
    netMinor: number;
  }[];
  catalogSnapshot?: {
    id: string;
    name: string;
    slug: string;
    categoryName: string;
    status: string;
    showOnRail: boolean;
    frontImage: string | null;
    effectivePriceMinor: number;
    basePriceMinor: number;
    totalStock: number;
    retailValueMinor: number;
    variants: {
      id: string;
      size: string;
      sku: string;
      stockQuantity: number;
      lowStockThreshold: number;
    }[];
  }[];
  storeReadiness?: {
    enabledPaymentsCount: number;
    totalPaymentsCount: number;
    paymentNames: string[];
    activeShippingZonesCount: number;
    shippingZoneNames: string[];
    publishedPagesCount: number;
    totalPagesCount: number;
    enabledFlagsCount: number;
    totalFlagsCount: number;
    enabledTemplatesCount: number;
    totalTemplatesCount: number;
    staffCount: number;
  };
  lowStockVariants?: {
    variantId: string;
    sku: string;
    size: string;
    stockQuantity: number;
    lowStockThreshold: number;
    productName: string;
  }[];
  topProducts?: { name: string; units: number; revenueMinor: number }[];
  recentOrders?: {
    id: string;
    orderNumber: string;
    customerName: string;
    customerPhone?: string;
    status: string;
    paymentStatus: string;
    fulfillmentStatus: string;
    paymentMethodName: string;
    totalMinor: number;
    createdAt: string;
  }[];
  recentActivity?: {
    id: string;
    kind: "audit" | "stock";
    action: string;
    summary: string;
    actor: string;
    createdAt: string;
  }[];
}

function formatCompactTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatCountMoneyMinor(rawMinor: number) {
  return formatMoneyMinor(Math.round(rawMinor / 100) * 100);
}

function KpiTile({
  i,
  tone,
  label,
  tip,
  value,
  format,
  subLeft,
  subRight,
  more,
  onMore,
  children,
}: {
  i: number;
  tone: "sky" | "mint" | "lemon" | "coral";
  label: string;
  tip: string;
  value: number;
  format: (n: number) => string;
  subLeft: string;
  subRight?: string;
  more?: string;
  onMore?: () => void;
  children: React.ReactNode;
}) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: CB_BACK, delay: 0.08 + i * 0.07 }}
      whileHover={{ y: -3, transition: { duration: 0.35, ease: CB_BACK } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
        {label} <CorbelInfoDot text={tip} />
      </h2>

      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.08] tracking-[-0.025em] max-sm:text-[21px]">
            <CorbelCount value={value} format={format} duration={1.05} delay={0.18 + i * 0.05} />
          </p>
          <p className="cb-faint flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] tabular-nums">
            <span>{subLeft}</span>
            {subRight && (
              <>
                <span aria-hidden="true">·</span>
                <span>{subRight}</span>
              </>
            )}
          </p>
        </div>
        <div
          className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden"
          aria-hidden="true"
        >
          {children}
        </div>
      </div>

      {more && onMore && (
        <button
          type="button"
          onClick={onMore}
          className="cb-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-left text-[12px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current"
        >
          {more}
        </button>
      )}
    </motion.article>
  );
}

export function AdminOverviewPanel({
  overview,
  loading,
  onNavigate,
  canAccess,
}: {
  overview: OverviewPayload | null;
  loading: boolean;
  onNavigate: (tab: OverviewTargetTab) => void;
  canAccess: (tab: OverviewTargetTab) => boolean;
}) {
  const [rangeDays, setRangeDays] = React.useState<7 | 14 | 30>(14);

  if (loading || !overview) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="cb-pane h-[146px] animate-pulse p-5" />
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="cb-pane h-[330px] animate-pulse xl:col-span-4" />
          <div className="cb-pane h-[330px] animate-pulse xl:col-span-8" />
        </div>
      </div>
    );
  }

  const {
    kpis,
    dailyTrend = [],
    catalogSnapshot = [],
    storeReadiness,
    lowStockVariants = [],
    recentOrders = [],
    recentActivity = [],
  } = overview;

  const hasReports = typeof kpis.netRevenueMinor === "number";
  const hasOrders = Boolean(kpis.statusCounts);
  const hasInventory = typeof kpis.totalStockUnits === "number";

  const series = dailyTrend.slice(-rangeDays);
  const last3Rev = dailyTrend.slice(-3).map((d) => d.netMinor);
  const sparkOrders = dailyTrend.slice(-8).map((d) => d.orders);
  const stockEq = catalogSnapshot.slice(0, 8).map((p) => p.totalStock);

  const activeSkus = Math.max(1, kpis.activeVariantsCount ?? 0);
  const lowSkus = kpis.lowStockCount ?? 0;
  const healthyRatio = Math.max(0, Math.min(1, (activeSkus - lowSkus) / activeSkus));

  // Deterministic Store Health Score (0-100) computed strictly from real readiness checks
  const healthChecks: {
    label: string;
    detail: string;
    healthy: boolean;
    icon: React.ReactNode;
    tab: OverviewTargetTab;
  }[] = [
    ...(storeReadiness
      ? [
          {
            label: "Checkout payments",
            detail: `${storeReadiness.enabledPaymentsCount}/${storeReadiness.totalPaymentsCount} active`,
            healthy: storeReadiness.enabledPaymentsCount > 0,
            icon: <CreditCard className="size-3.5" />,
            tab: "settings" as const,
          },
          {
            label: "Bangladesh shipping",
            detail: `${storeReadiness.activeShippingZonesCount} zones active`,
            healthy: storeReadiness.activeShippingZonesCount > 0,
            icon: <Truck className="size-3.5" />,
            tab: "settings" as const,
          },
        ]
      : []),
    ...(hasInventory
      ? [
          {
            label: "SKU stock health",
            detail: lowSkus === 0 ? `${activeSkus} SKUs healthy` : `${lowSkus} low-stock alert(s)`,
            healthy: lowSkus === 0,
            icon: <Boxes className="size-3.5" />,
            tab: "inventory" as const,
          },
        ]
      : []),
    ...(storeReadiness
      ? [
          {
            label: "Storefront CMS",
            detail: `${storeReadiness.publishedPagesCount}/${storeReadiness.totalPagesCount} pages live`,
            healthy: storeReadiness.publishedPagesCount > 0,
            icon: <FileText className="size-3.5" />,
            tab: "cms" as const,
          },
          {
            label: "Platform flags",
            detail: `${storeReadiness.enabledFlagsCount}/${storeReadiness.totalFlagsCount} enabled`,
            healthy: storeReadiness.enabledFlagsCount > 0,
            icon: <Plug className="size-3.5" />,
            tab: "integrations" as const,
          },
        ]
      : []),
  ];

  const healthyChecksCount = healthChecks.filter((c) => c.healthy).length;
  const readinessScore =
    healthChecks.length > 0
      ? Math.round((healthyChecksCount / healthChecks.length) * 100)
      : Math.round(healthyRatio * 100);

  // Stock breakdown donut slices grouped by real category
  const categoryTotals = new Map<string, { units: number; pieces: number }>();
  for (const item of catalogSnapshot) {
    const prev = categoryTotals.get(item.categoryName) ?? { units: 0, pieces: 0 };
    categoryTotals.set(item.categoryName, {
      units: prev.units + item.totalStock,
      pieces: prev.pieces + 1,
    });
  }
  const donutSlices = Array.from(categoryTotals.entries()).map(([label, stats]) => ({
    label,
    value: stats.units,
    sublabel: `${stats.pieces} ${stats.pieces === 1 ? "garment" : "garments"}`,
  }));

  const kpiNodes: React.ReactNode[] = [];

  if (hasReports) {
    kpiNodes.push(
      <KpiTile
        key="net-revenue"
        i={kpiNodes.length}
        tone="sky"
        label="Net revenue"
        tip="Live net BDT revenue across DRIP 4 orders after refunds."
        value={kpis.netRevenueMinor ?? 0}
        format={formatCountMoneyMinor}
        subLeft={`Today ${formatMoneyMinor(kpis.todaySalesMinor ?? 0)}`}
        subRight={`Paid ${formatMoneyMinor(kpis.paidRevenueMinor ?? 0)}`}
        more={canAccess("reports") ? "See reports" : undefined}
        onMore={canAccess("reports") ? () => onNavigate("reports") : undefined}
      >
        <CorbelMiniBars values={last3Rev} delay={0.35} />
      </KpiTile>,
    );
  }

  if (hasOrders && kpis.statusCounts) {
    const sc = kpis.statusCounts;
    const openCount = sc.pending + sc.processing;
    kpiNodes.push(
      <KpiTile
        key="orders"
        i={kpiNodes.length}
        tone="mint"
        label="Orders pipeline"
        tip="Total recorded orders across all statuses in SQLite."
        value={sc.total}
        format={(n) => String(Math.round(n))}
        subLeft={openCount > 0 ? `${openCount} open` : "Clear queue"}
        subRight={`${sc.completed} completed`}
        more={canAccess("orders") ? "Open orders" : undefined}
        onMore={canAccess("orders") ? () => onNavigate("orders") : undefined}
      >
        <CorbelSpark values={sparkOrders} delay={0.35} />
      </KpiTile>,
    );
  }

  if (hasInventory) {
    kpiNodes.push(
      <KpiTile
        key="inventory"
        i={kpiNodes.length}
        tone="lemon"
        label="Inventory value"
        tip="Total live retail value of all active garment SKUs in stock."
        value={kpis.inventoryRetailValueMinor ?? 0}
        format={formatCountMoneyMinor}
        subLeft={`${kpis.totalStockUnits ?? 0} units`}
        subRight={lowSkus > 0 ? `${lowSkus} low stock` : `${activeSkus} SKUs healthy`}
        more={canAccess("inventory") ? "Inventory ledger" : undefined}
        onMore={canAccess("inventory") ? () => onNavigate("inventory") : undefined}
      >
        <CorbelMiniRing share={healthyRatio} delay={0.35} />
      </KpiTile>,
    );
  }

  if (hasReports) {
    kpiNodes.push(
      <KpiTile
        key="aov"
        i={kpiNodes.length}
        tone="coral"
        label="Average order"
        tip="Average BDT order value across recorded orders."
        value={kpis.averageOrderValueMinor ?? 0}
        format={formatCountMoneyMinor}
        subLeft={`${kpis.totalCustomers ?? 0} customers`}
        subRight={`${kpis.activeCouponsCount ?? 0} active coupons`}
        more={canAccess("customers") ? "See customers" : undefined}
        onMore={canAccess("customers") ? () => onNavigate("customers") : undefined}
      >
        <CorbelEqualiser values={stockEq} delay={0.35} />
      </KpiTile>,
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Row 1: 4 Corbel Solid Architectural KPI Tiles */}
      {kpiNodes.length > 0 && (
        <section
          aria-label="Key store metrics"
          className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4"
        >
          {kpiNodes}
        </section>
      )}

      {/* Row 2: Corbel Dark Monolith Store Health Gauge (4 cols) + Travelling-Lens Revenue Bars (8 cols) */}
      <div className="grid grid-cols-12 gap-4">
        <CorbelLand
          i={1}
          label="Store readiness"
          className="cb-ocean col-span-12 flex flex-col p-5 max-sm:p-4 xl:col-span-4"
        >
          <header className="mb-2 flex min-h-8 items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
              Store readiness{" "}
              <CorbelInfoDot text="Computed directly from live payment, shipping, stock, CMS, and flag configuration." />
            </h2>
          </header>

          <CorbelGauge
            score={readinessScore}
            badgeText={
              healthChecks.length > 0 ? `${healthyChecksCount}/${healthChecks.length}` : undefined
            }
            caption="live system checks"
          />

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={readinessScore}
              className="mt-4 grid gap-1"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: CB_EXPO }}
            >
              <h3 className="text-sm font-semibold">
                {readinessScore === 100
                  ? "All systems ready for dispatch"
                  : lowSkus > 0
                    ? `${lowSkus} SKU(s) need restocking`
                    : "Store configuration active"}
              </h3>
              <p className="cb-muted text-[12px]">
                {kpis.publishedProducts ?? 0}/{kpis.totalProducts ?? 0} garments live on the
                storefront rail · Sylhet studio ledger synced.
              </p>
            </motion.div>
          </AnimatePresence>

          {healthChecks.length > 0 && (
            <ul className="mt-4 grid gap-1.5 border-t border-white/10 pt-3">
              {healthChecks.slice(0, 4).map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 opacity-85">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                    {item.healthy ? (
                      <CheckCircle2 className="size-3.5 text-[var(--cb-up)]" />
                    ) : (
                      <AlertTriangle className="size-3.5 text-[var(--cb-down)]" />
                    )}
                    <span className="opacity-80">{item.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {canAccess("settings") && (
            <button
              type="button"
              onClick={() => onNavigate(lowSkus > 0 && canAccess("inventory") ? "inventory" : "settings")}
              className="mt-auto inline-flex items-center gap-1.5 self-start pt-4 text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current"
            >
              <span>{lowSkus > 0 ? "Review low stock" : "Configure store settings"}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </CorbelLand>

        {series.length > 0 ? (
          <CorbelLand
            i={2}
            label="Revenue velocity"
            className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-8"
          >
            <CorbelRevenueLensChart
              series={series}
              rangeDays={rangeDays}
              onRangeChange={setRangeDays}
            />
          </CorbelLand>
        ) : (
          <CorbelLand
            i={2}
            label="Recent orders"
            className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-8"
          >
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
              <ShoppingBag className="cb-faint size-6" />
              <p className="mt-2 text-sm font-semibold">Revenue trend awaiting report permission</p>
              <p className="cb-muted mt-1 text-xs">
                Switch tabs above to inspect orders, products, or inventory.
              </p>
            </div>
          </CorbelLand>
        )}
      </div>

      {/* Row 3: Stock Breakdown Donut (5 cols) + Recent Orders & Low-Stock Action Queue (7 cols) */}
      <div className="grid grid-cols-12 gap-4">
        {donutSlices.length > 0 && (
          <CorbelLand
            i={3}
            label="Inventory by category"
            className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-5"
          >
            <CorbelStockDonut
              title="Stock by category"
              info="Live on-hand garment units distributed across storefront collections."
              totalLabel={`${kpis.totalStockUnits ?? 0} total units`}
              slices={donutSlices}
            />
          </CorbelLand>
        )}

        <CorbelLand
          i={4}
          label="Recent orders"
          className={`cb-pane col-span-12 overflow-hidden p-5 max-sm:p-4 ${donutSlices.length > 0 ? "xl:col-span-7" : ""}`}
        >
          <header className="mb-3.5 flex min-h-8 items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
              Recent orders{" "}
              <CorbelInfoDot text="Latest guest and registered orders recorded in SQLite." />
            </h2>
            {canAccess("orders") && (
              <button
                type="button"
                onClick={() => onNavigate("orders")}
                className="cb-muted inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--cb-text)]"
              >
                <span>View all</span>
                <ArrowUpRight className="size-3.5" />
              </button>
            )}
          </header>

          {recentOrders.length === 0 ? (
            <div className="cb-well flex flex-col items-center justify-center rounded-2xl px-4 py-10 text-center">
              <ShoppingBag className="cb-faint size-5" />
              <p className="mt-2 text-sm font-semibold">No orders placed yet</p>
              <p className="cb-muted mt-1 max-w-[36ch] text-xs">
                Place a test order from the storefront or quick-claim band to see live fulfillment
                and revenue metrics update here.
              </p>
              <Link
                href="/shop"
                className="cb-btn cb-btn-ink mt-4"
              >
                <span>Open storefront</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="cb-muted border-b border-[var(--cb-line)] text-left text-[11px] uppercase tracking-[0.06em]">
                    <th className="py-2 pr-3 font-semibold">Order</th>
                    <th className="px-3 py-2 font-semibold">Customer</th>
                    <th className="px-3 py-2 font-semibold max-sm:hidden">Payment</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="py-2 pl-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cb-line)]">
                  {recentOrders.slice(0, 6).map((ord) => (
                    <tr
                      key={ord.id}
                      onClick={() => canAccess("orders") && onNavigate("orders")}
                      className="cursor-pointer transition-colors hover:bg-[var(--cb-well)]"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-xs font-semibold">
                        {ord.orderNumber}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="block font-medium">{ord.customerName}</span>
                        <span className="cb-faint block text-[11px]">
                          {formatCompactTime(ord.createdAt)}
                        </span>
                      </td>
                      <td className="cb-muted whitespace-nowrap px-3 py-2.5 text-xs max-sm:hidden">
                        {ord.paymentMethodName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatMoneyMinor(ord.totalMinor)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-3 text-right">
                        <AdminStatusPill label={ord.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Low-stock alert ribbon if any SKUs are below threshold */}
          {lowStockVariants.length > 0 && (
            <div className="mt-4 rounded-2xl border border-[var(--cb-down)]/25 bg-[var(--cb-down-soft)] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--cb-down)]">
                  <AlertTriangle className="size-3.5" />
                  <span>{lowStockVariants.length} variant(s) at or below low-stock threshold</span>
                </span>
                {canAccess("inventory") && (
                  <button
                    type="button"
                    onClick={() => onNavigate("inventory")}
                    className="text-xs font-semibold text-[var(--cb-down)] underline underline-offset-4"
                  >
                    Restock in ledger →
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {lowStockVariants.slice(0, 5).map((v) => (
                  <span
                    key={v.variantId}
                    className="rounded-full bg-white/75 px-2.5 py-0.5 text-[11px] font-medium text-[#14202a]"
                  >
                    {v.productName} ({v.size}): {v.stockQuantity} left
                  </span>
                ))}
              </div>
            </div>
          )}
        </CorbelLand>
      </div>

      {/* Row 4: Live Rail Garment Stock Matrix + Recent Studio Activity */}
      <div className="grid grid-cols-12 gap-4">
        {catalogSnapshot.length > 0 && (
          <CorbelLand
            i={5}
            label="Live rail catalog"
            className={`cb-pane col-span-12 p-5 max-sm:p-4 ${recentActivity.length > 0 ? "xl:col-span-8" : ""}`}
          >
            <header className="mb-3.5 flex min-h-8 items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                <Package className="size-4" />
                <span>Live catalog & SKU matrix</span>
              </h2>
              {canAccess("products") && (
                <button
                  type="button"
                  onClick={() => onNavigate("products")}
                  className="cb-muted inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--cb-text)]"
                >
                  <span>Manage catalog</span>
                  <ArrowUpRight className="size-3.5" />
                </button>
              )}
            </header>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {catalogSnapshot.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="cb-well flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-[var(--cb-glass-2)]"
                >
                  <div className="flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--cb-glass-3)] p-1">
                    {item.frontImage ? (
                      <img
                        src={item.frontImage}
                        alt={item.name}
                        className="h-full w-auto object-contain"
                      />
                    ) : (
                      <Package className="cb-faint size-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{item.name}</p>
                    <p className="cb-faint mt-0.5 text-[11px] tabular-nums">
                      {formatMoneyMinor(item.effectivePriceMinor)} · {item.totalStock} in stock
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {item.variants.map((v) => (
                        <span
                          key={v.id}
                          className={`rounded-md px-1.5 py-px text-[10px] font-semibold tabular-nums ${
                            v.stockQuantity === 0
                              ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)] line-through"
                              : v.stockQuantity <= v.lowStockThreshold
                                ? "bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]"
                                : "bg-[var(--cb-glass-3)] text-[var(--cb-text)]"
                          }`}
                        >
                          {v.size}:{v.stockQuantity}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CorbelLand>
        )}

        {recentActivity.length > 0 && (
          <CorbelLand
            i={6}
            label="Recent studio activity"
            className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-4"
          >
            <header className="mb-3.5 flex min-h-8 items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                <Activity className="size-4" />
                <span>Studio activity</span>
              </h2>
              {canAccess("staff") && (
                <button
                  type="button"
                  onClick={() => onNavigate("staff")}
                  className="cb-muted inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--cb-text)]"
                >
                  <span>Audit log</span>
                  <ArrowUpRight className="size-3.5" />
                </button>
              )}
            </header>
            <ol className="m-0 grid list-none gap-2.5 p-0">
              {recentActivity.slice(0, 6).map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start gap-2.5 border-b border-[var(--cb-line)] pb-2.5 last:border-b-0 last:pb-0"
                >
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      ev.kind === "stock" ? "bg-[var(--cb-warn)]" : "bg-[var(--cb-primary)]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium leading-snug">{ev.summary}</p>
                    <p className="cb-faint mt-0.5 text-[11px]">
                      {ev.actor} · {formatCompactTime(ev.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </CorbelLand>
        )}
      </div>
    </div>
  );
}
