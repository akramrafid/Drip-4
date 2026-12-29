"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Package,
  Plug,
  ShoppingBag,
  Truck,
} from "lucide-react";
import {
  AdminStatusPill,
  adminBtnSecondary,
  adminSurfaceClass,
} from "@/components/admin/admin-ui";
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
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  if (loading || !overview) {
    return (
      <div className="space-y-6">
        <div
          className={`${adminSurfaceClass} grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4 xl:divide-x`}
        >
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-2.5 p-5">
              <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
              <div className="h-8 w-32 animate-pulse rounded bg-muted" />
              <div className="h-3 w-36 animate-pulse rounded bg-muted/70" />
            </div>
          ))}
        </div>
        <div className="grid gap-6 xl:grid-cols-12">
          <div className={`${adminSurfaceClass} h-72 animate-pulse bg-card xl:col-span-8`} />
          <div className={`${adminSurfaceClass} h-72 animate-pulse bg-card xl:col-span-4`} />
        </div>
      </div>
    );
  }

  const {
    kpis,
    dailyTrend,
    catalogSnapshot,
    storeReadiness,
    lowStockVariants = [],
    recentOrders,
    recentActivity = [],
  } = overview;

  const hasReports = typeof kpis.netRevenueMinor === "number";
  const hasOrders = Boolean(kpis.statusCounts);
  const hasInventory = typeof kpis.totalStockUnits === "number";

  const series = (dailyTrend ?? []).slice(-rangeDays);
  const rangeOrders = series.reduce((sum, d) => sum + d.orders, 0);
  const rangeNetMinor = series.reduce((sum, d) => sum + d.netMinor, 0);
  const rangeGrossMinor = series.reduce((sum, d) => sum + d.grossMinor, 0);
  const maxVal = Math.max(...series.map((d) => d.netMinor), 0);
  const scaleCeiling = maxVal > 0 ? Math.ceil(maxVal / 100000) * 100000 : 100000;
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] ?? null : null;

  const kpiCards: React.ReactNode[] = [];

  if (hasReports) {
    kpiCards.push(
      <div key="net-revenue" className="flex flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Net Revenue</span>
          <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
            Today {formatMoneyMinor(kpis.todaySalesMinor ?? 0)}
          </span>
        </div>
        <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {formatMoneyMinor(kpis.netRevenueMinor ?? 0)}
        </p>
        <p className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Gross {formatMoneyMinor(kpis.grossSalesMinor ?? 0)}</span>
          <span>Paid {formatMoneyMinor(kpis.paidRevenueMinor ?? 0)}</span>
        </p>
      </div>,
    );
  }

  if (hasOrders && kpis.statusCounts) {
    const sc = kpis.statusCounts;
    kpiCards.push(
      <div key="orders-pipeline" className="flex flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Orders Pipeline</span>
          {sc.pending + sc.processing > 0 ? (
            <AdminStatusPill label={`${sc.pending + sc.processing} open`} tone="warning" />
          ) : (
            <span className="text-[10px] font-medium text-muted-foreground">Clear queue</span>
          )}
        </div>
        <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {sc.total}
        </p>
        <p className="mt-2.5 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>{sc.pending} pending</span>
          <span aria-hidden="true">·</span>
          <span>{sc.processing} processing</span>
          <span aria-hidden="true">·</span>
          <span>{sc.completed} done</span>
        </p>
      </div>,
    );
  }

  if (hasReports) {
    kpiCards.push(
      <div key="aov" className="flex flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Average Order Value</span>
          {typeof kpis.totalCustomers === "number" && (
            <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
              {kpis.totalCustomers} registered
            </span>
          )}
        </div>
        <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {formatMoneyMinor(kpis.averageOrderValueMinor ?? 0)}
        </p>
        <p className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>{kpis.activeCouponsCount ?? 0} active coupons</span>
          <span>Gift credit {formatMoneyMinor(kpis.activeGiftCardsBalanceMinor ?? 0)}</span>
        </p>
      </div>,
    );
  }

  if (hasInventory) {
    const lowCount = kpis.lowStockCount ?? 0;
    kpiCards.push(
      <div key="inventory" className="flex flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Inventory Retail Value</span>
          <span
            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
              lowCount > 0
                ? "bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]"
                : "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
            }`}
          >
            {lowCount > 0 ? `${lowCount} low` : "Healthy"}
          </span>
        </div>
        <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {formatMoneyMinor(kpis.inventoryRetailValueMinor ?? 0)}
        </p>
        <p className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>
            {kpis.totalStockUnits ?? 0} units across {kpis.activeVariantsCount ?? 0} SKUs
          </span>
          <span>
            {kpis.publishedProducts ?? 0}/{kpis.totalProducts ?? 0} live
          </span>
        </p>
      </div>,
    );
  }

  const kpiGridCols =
    kpiCards.length >= 4
      ? "sm:grid-cols-2 xl:grid-cols-4 xl:divide-x"
      : kpiCards.length === 3
        ? "sm:grid-cols-3 sm:divide-x"
        : kpiCards.length === 2
          ? "sm:grid-cols-2 sm:divide-x"
          : "grid-cols-1";

  const readinessItems: {
    label: string;
    detail: string;
    healthy: boolean;
    icon: React.ReactNode;
    tab: OverviewTargetTab;
  }[] = storeReadiness
    ? [
        {
          label: "Checkout Payments",
          detail: `${storeReadiness.enabledPaymentsCount}/${storeReadiness.totalPaymentsCount} active · ${storeReadiness.paymentNames.slice(0, 2).join(", ")}${storeReadiness.paymentNames.length > 2 ? ` +${storeReadiness.paymentNames.length - 2}` : ""}`,
          healthy: storeReadiness.enabledPaymentsCount > 0,
          icon: <CreditCard className="size-3.5" />,
          tab: "settings",
        },
        {
          label: "Bangladesh Shipping",
          detail: `${storeReadiness.activeShippingZonesCount} zones configured`,
          healthy: storeReadiness.activeShippingZonesCount > 0,
          icon: <Truck className="size-3.5" />,
          tab: "settings",
        },
        ...(hasInventory
          ? [
              {
                label: "Stock Thresholds",
                detail:
                  (kpis.lowStockCount ?? 0) === 0
                    ? `All ${kpis.activeVariantsCount ?? 0} active SKUs healthy`
                    : `${kpis.lowStockCount ?? 0} SKU(s) at or below alert level`,
                healthy: (kpis.lowStockCount ?? 0) === 0,
                icon: <Boxes className="size-3.5" />,
                tab: "inventory" as const,
              },
            ]
          : []),
        {
          label: "Storefront CMS",
          detail: `${storeReadiness.publishedPagesCount}/${storeReadiness.totalPagesCount} editorial & policy pages live`,
          healthy: storeReadiness.publishedPagesCount > 0,
          icon: <FileText className="size-3.5" />,
          tab: "cms",
        },
        {
          label: "Platform Extensions",
          detail: `${storeReadiness.enabledFlagsCount}/${storeReadiness.totalFlagsCount} modules enabled`,
          healthy: storeReadiness.enabledFlagsCount > 0,
          icon: <Plug className="size-3.5" />,
          tab: "integrations",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {kpiCards.length > 0 && (
        <section
          aria-label="Key store metrics"
          className={`${adminSurfaceClass} grid grid-cols-1 divide-y divide-border sm:divide-y-0 ${kpiGridCols}`}
        >
          {kpiCards}
        </section>
      )}

      {/* Main Asymmetric 8/4 Operational Workspace */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left 8 Columns: Revenue Velocity Chart + Live Catalog Stock Matrix */}
        <div className="min-w-0 space-y-6 xl:col-span-8">
          {dailyTrend && series.length > 0 && (
            <section className={`${adminSurfaceClass} p-5 sm:p-6`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Revenue Velocity
                  </h2>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                    {activePoint ? (
                      <>
                        <span className="font-medium text-foreground">{activePoint.label}</span>
                        <span>Net {formatMoneyMinor(activePoint.netMinor)}</span>
                        <span>Gross {formatMoneyMinor(activePoint.grossMinor)}</span>
                        <span>
                          {activePoint.orders} {activePoint.orders === 1 ? "order" : "orders"}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          Last {rangeDays} days ·{" "}
                          <strong className="font-medium text-foreground">
                            {formatMoneyMinor(rangeNetMinor)}
                          </strong>{" "}
                          net
                        </span>
                        <span>
                          {rangeOrders} {rangeOrders === 1 ? "order" : "orders"}
                        </span>
                        {rangeGrossMinor !== rangeNetMinor && (
                          <span>Gross {formatMoneyMinor(rangeGrossMinor)}</span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Chart date range"
                    className="inline-flex rounded-lg border border-border bg-[var(--admin-surface-subtle)] p-0.5"
                  >
                    {([7, 14, 30] as const).map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => {
                          setRangeDays(days);
                          setHoveredIdx(null);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                          rangeDays === days
                            ? "bg-card text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.06)]"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {days}D
                      </button>
                    ))}
                  </div>
                  {canAccess("reports") && (
                    <button
                      type="button"
                      onClick={() => onNavigate("reports")}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      Full report
                      <ArrowRight className="size-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Calibrated Architectural Bar Chart */}
              <div className="mt-5">
                <div className="relative h-44 w-full">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-6"
                  >
                    {[1, 0.5, 0].map((ratio) => (
                      <div key={ratio} className="flex items-center gap-3">
                        <span className="w-12 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground/75">
                          {formatMoneyMinor(Math.round(scaleCeiling * ratio))}
                        </span>
                        <div className="h-px flex-1 border-t border-dashed border-border/80" />
                      </div>
                    ))}
                  </div>

                  <div className="relative flex h-full items-end gap-1 pl-[60px] pb-6 pt-1">
                    {series.map((day, idx) => {
                      const heightPct =
                        maxVal > 0 && day.netMinor > 0
                          ? Math.max(6, Math.round((day.netMinor / scaleCeiling) * 100))
                          : 0;
                      const isHovered = hoveredIdx === idx;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onFocus={() => setHoveredIdx(idx)}
                          onBlur={() => setHoveredIdx(null)}
                          aria-label={`${day.label}: ${formatMoneyMinor(day.netMinor)}, ${day.orders} orders`}
                          className="group relative flex h-full flex-1 flex-col justify-end outline-none"
                        >
                          <div
                            className={`mx-auto w-full max-w-[26px] rounded-t-[4px] transition-all duration-150 ${
                              heightPct > 0
                                ? isHovered
                                  ? "bg-foreground"
                                  : "bg-foreground/78 group-hover:bg-foreground"
                                : isHovered
                                  ? "h-[3px] bg-foreground/35"
                                  : "h-[2px] bg-border"
                            }`}
                            style={heightPct > 0 ? { height: `${heightPct}%` } : undefined}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <div className="absolute inset-x-0 bottom-0 flex justify-between pl-[60px] text-[10px] tabular-nums text-muted-foreground">
                    <span>{series[0]?.label}</span>
                    <span>{series[Math.floor(series.length / 2)]?.label}</span>
                    <span>{series[series.length - 1]?.label}</span>
                  </div>
                </div>

                {rangeOrders === 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-[var(--admin-surface-subtle)] px-3.5 py-2.5 text-xs">
                    <span className="text-muted-foreground">
                      Live ledger connected — awaiting first completed checkout to populate daily
                      bars.
                    </span>
                    <Link
                      href="/checkout"
                      className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:opacity-75"
                    >
                      Open checkout
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </section>
          )}

          {catalogSnapshot && (
            <section className={`${adminSurfaceClass} overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Live Collection & Size Stock
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {catalogSnapshot.length} garments · {kpis.totalStockUnits ?? 0} sellable units ·{" "}
                    {formatMoneyMinor(kpis.inventoryRetailValueMinor ?? 0)} total retail stock
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canAccess("inventory") && (
                    <button
                      type="button"
                      onClick={() => onNavigate("inventory")}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      Stock ledger
                    </button>
                  )}
                  {canAccess("products") && (
                    <button
                      type="button"
                      onClick={() => onNavigate("products")}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-foreground px-3 text-xs font-medium text-background transition-opacity hover:opacity-90"
                    >
                      Manage catalog
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-[var(--admin-surface-subtle)] text-[11px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5 sm:px-6">Garment</th>
                      <th className="px-4 py-2.5">Price</th>
                      <th className="px-4 py-2.5">Size Matrix</th>
                      <th className="px-4 py-2.5 text-right">Units</th>
                      <th className="px-5 py-2.5 text-right sm:px-6">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/75">
                    {catalogSnapshot.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          if (canAccess("products")) onNavigate("products");
                        }}
                        className={`transition-colors ${
                          canAccess("products") ? "cursor-pointer hover:bg-muted/40" : ""
                        }`}
                      >
                        <td className="px-5 py-3 sm:px-6">
                          <div className="flex items-center gap-3">
                            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-[var(--admin-thumb-mat)] p-1">
                              {item.frontImage ? (
                                <img
                                  src={item.frontImage}
                                  alt={item.name}
                                  className="h-full w-auto object-contain"
                                />
                              ) : (
                                <Package className="size-4 text-muted-foreground" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{item.name}</p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span>{item.categoryName}</span>
                                {item.showOnRail && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-foreground/75">On Rail</span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium tabular-nums text-foreground whitespace-nowrap">
                          {formatMoneyMinor(item.effectivePriceMinor)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {item.variants.map((v) => {
                              const low = v.stockQuantity <= v.lowStockThreshold;
                              return (
                                <span
                                  key={v.id}
                                  title={`${v.sku}: ${v.stockQuantity} in stock`}
                                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                                    low
                                      ? "border-[var(--admin-danger)]/35 bg-[var(--admin-danger-soft)] font-semibold text-[var(--admin-danger)]"
                                      : "border-border/80 bg-[var(--admin-surface-subtle)] text-muted-foreground"
                                  }`}
                                >
                                  <span className="font-sans font-medium text-foreground">
                                    {v.size}
                                  </span>
                                  <span>{v.stockQuantity}</span>
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-foreground whitespace-nowrap">
                          {item.totalStock}
                        </td>
                        <td className="px-5 py-3 text-right font-medium tabular-nums text-muted-foreground whitespace-nowrap sm:px-6">
                          {formatMoneyMinor(item.retailValueMinor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        {/* Right 4 Columns: Orders Queue + Store Readiness + Operations Ledger */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          {recentOrders && kpis.statusCounts && (
            <section className={`${adminSurfaceClass} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                  Fulfillment Queue
                </h2>
                {canAccess("orders") && (
                  <button
                    type="button"
                    onClick={() => onNavigate("orders")}
                    className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    All orders
                  </button>
                )}
              </div>

              <div className="mt-3.5 grid grid-cols-4 divide-x divide-border rounded-lg border border-border bg-[var(--admin-surface-subtle)] text-center">
                {[
                  { label: "Pending", value: kpis.statusCounts.pending, tab: "orders" as const },
                  { label: "Packing", value: kpis.statusCounts.processing, tab: "orders" as const },
                  { label: "Done", value: kpis.statusCounts.completed, tab: "orders" as const },
                  { label: "Returns", value: kpis.openReturnsCount ?? 0, tab: "returns" as const },
                ].map((cell) => (
                  <button
                    key={cell.label}
                    type="button"
                    onClick={() => {
                      if (canAccess(cell.tab)) onNavigate(cell.tab);
                    }}
                    className="px-2 py-2.5 transition-colors hover:bg-card"
                  >
                    <p className="text-base font-semibold tabular-nums text-foreground">
                      {cell.value}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{cell.label}</p>
                  </button>
                ))}
              </div>

              <div className="mt-4">
                {recentOrders.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-[var(--admin-surface-subtle)]/70 px-4 py-6 text-center">
                    <ShoppingBag
                      className="mx-auto size-5 text-muted-foreground/70"
                      strokeWidth={1.6}
                    />
                    <p className="mt-2 text-xs font-medium text-foreground">No orders placed yet</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Orders placed via COD, bKash, Nagad, or SSLCommerz appear here in real time.
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-2">
                      <Link href="/checkout" className={adminBtnSecondary}>
                        Test checkout
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-border/75 text-xs">
                    {recentOrders.slice(0, 6).map((o) => (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (canAccess("orders")) onNavigate("orders");
                          }}
                          className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-muted/35"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-foreground">
                                {o.orderNumber}
                              </span>
                              <AdminStatusPill label={o.status} />
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {o.customerName} · {o.paymentMethodName}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-foreground">
                            {formatMoneyMinor(o.totalMinor)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {(storeReadiness || lowStockVariants.length > 0) && (
            <section className={`${adminSurfaceClass} p-5`}>
              {storeReadiness && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                      Store Operations Health
                    </h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--admin-positive)]">
                      <CheckCircle2 className="size-3.5" />
                      Operational
                    </span>
                  </div>

                  <ul className="mt-3 divide-y divide-border/70">
                    {readinessItems.map((row) => (
                      <li key={row.label}>
                        <button
                          type="button"
                          disabled={!canAccess(row.tab)}
                          onClick={() => onNavigate(row.tab)}
                          className="group flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors disabled:cursor-default"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border ${
                                row.healthy
                                  ? "border-[var(--admin-positive)]/25 bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                  : "border-[var(--admin-warning)]/25 bg-[var(--admin-warning-soft)] text-[var(--admin-warning)]"
                              }`}
                            >
                              {row.icon}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-foreground group-hover:underline">
                                {row.label}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {row.detail}
                              </p>
                            </div>
                          </div>
                          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {lowStockVariants.length > 0 && (
                <div
                  className={`${storeReadiness ? "mt-3" : ""} rounded-lg border border-[var(--admin-danger)]/25 bg-[var(--admin-danger-soft)] p-3 text-xs`}
                >
                  <p className="flex items-center gap-1.5 font-medium text-[var(--admin-danger)]">
                    <AlertTriangle className="size-3.5" />
                    Restock Attention ({lowStockVariants.length})
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-foreground">
                    {lowStockVariants.slice(0, 4).map((v) => (
                      <li key={v.variantId} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {v.productName} ({v.size})
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--admin-danger)]">
                          {v.stockQuantity} left
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <section className={`${adminSurfaceClass} p-5`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Recent Ledger Activity
              </h2>
              {canAccess("staff") && (
                <button
                  type="button"
                  onClick={() => onNavigate("staff")}
                  className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Audit log
                </button>
              )}
            </div>

            {recentActivity.length === 0 ? (
              <p className="mt-4 py-4 text-center text-xs text-muted-foreground">
                Authorized ledger events will stream here automatically.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {recentActivity.slice(0, 6).map((ev) => (
                  <li key={ev.id} className="flex items-start gap-2.5 text-xs">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-border bg-[var(--admin-surface-subtle)] text-muted-foreground">
                      {ev.kind === "stock" ? (
                        <Boxes className="size-3" />
                      ) : (
                        <Activity className="size-3" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug text-foreground">{ev.summary}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="truncate">{ev.actor}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                          <Clock className="size-2.5" />
                          {formatCompactTime(ev.createdAt)}
                        </span>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
