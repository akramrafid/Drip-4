"use client";

import * as React from "react";
import { Download } from "lucide-react";
import type { AnalyticsReport } from "@/lib/domain/reports-service";
import { formatMoneyMinor } from "@/lib/domain/money";

export function AdminReportsPanel() {
  const [from, setFrom] = React.useState(() =>
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [to, setTo] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = React.useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/admin/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.report) setReport(data.report);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [from, to]);

  const maxDailyNet = Math.max(1, ...(report?.dailySeries.map((d) => d.netMinor) ?? [1]));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Analytics & Financial Reports</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Authoritative metrics aggregated directly from order snapshots, discounts, taxes,
            shipping, and refund ledgers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-9 rounded-full border border-border bg-background px-3"
          />
          <span className="text-muted-foreground">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-9 rounded-full border border-border bg-background px-3"
          />
          <a
            href={`/api/admin/reports?export=orders&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 font-medium hover:bg-muted"
          >
            <Download className="size-3.5" />
            Orders CSV
          </a>
          <a
            href="/api/admin/reports?export=products"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 font-medium hover:bg-muted"
          >
            <Download className="size-3.5" />
            Catalog CSV
          </a>
        </div>
      </div>

      {loading || !report ? (
        <p className="py-10 text-sm text-muted-foreground">Calculating report…</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Gross Merchandise Sales",
                value: formatMoneyMinor(report.summary.grossSalesMinor),
                sub: `${report.summary.orderCount} orders (${report.summary.cancelledCount} cancelled)`,
              },
              {
                label: "Net Revenue (After Refunds)",
                value: formatMoneyMinor(report.summary.netRevenueMinor),
                sub: `Paid collected: ${formatMoneyMinor(report.summary.paidRevenueMinor)}`,
              },
              {
                label: "Discounts & Refunds",
                value: formatMoneyMinor(
                  report.summary.discountsMinor +
                    report.summary.loyaltyDiscountsMinor +
                    report.summary.refundsMinor,
                ),
                sub: `Coupons: ${formatMoneyMinor(report.summary.discountsMinor)} · Refunds: ${formatMoneyMinor(report.summary.refundsMinor)}`,
              },
              {
                label: "AOV & Retention",
                value: formatMoneyMinor(report.summary.averageOrderValueMinor),
                sub: `${report.summary.uniqueCustomers} buyers · ${report.summary.repeatCustomers} repeat`,
              },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-border p-5">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
              </div>
            ))}
          </div>

          {/* Shipping & Tax Totals */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border px-4 py-3 text-xs">
              <span className="text-muted-foreground">Shipping Collected: </span>
              <span className="font-semibold tabular-nums">
                {formatMoneyMinor(report.summary.shippingCollectedMinor)}
              </span>
            </div>
            <div className="rounded-xl border border-border px-4 py-3 text-xs">
              <span className="text-muted-foreground">Tax / VAT Recorded: </span>
              <span className="font-semibold tabular-nums">
                {formatMoneyMinor(report.summary.taxCollectedMinor)}
              </span>
            </div>
            <div className="rounded-xl border border-border px-4 py-3 text-xs">
              <span className="text-muted-foreground">Gift Card Tender Redeemed: </span>
              <span className="font-semibold tabular-nums">
                {formatMoneyMinor(report.summary.giftCardsMinor)}
              </span>
            </div>
          </div>

          {/* Daily Net Revenue Bars */}
          <section className="rounded-2xl border border-border p-6">
            <h2 className="text-sm font-medium">Daily Net Revenue</h2>
            {report.dailySeries.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No non-cancelled orders in this date range.
              </p>
            ) : (
              <div className="mt-5 flex h-44 items-end gap-2 overflow-x-auto pt-4">
                {report.dailySeries.map((day) => {
                  const pct = Math.max(8, Math.round((day.netMinor / maxDailyNet) * 100));
                  return (
                    <div
                      key={day.date}
                      className="flex min-w-[44px] flex-1 flex-col items-center gap-1.5"
                    >
                      <span className="text-[10px] tabular-nums text-muted-foreground">
                        {formatMoneyMinor(day.netMinor)}
                      </span>
                      <div className="flex h-28 w-full items-end justify-center">
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-7 rounded-t-md bg-foreground/85 transition-all"
                          title={`${day.date}: ${day.orders} order(s), ${formatMoneyMinor(day.netMinor)}`}
                        />
                      </div>
                      <span className="text-[10px] tabular-nums text-muted-foreground">
                        {day.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Breakdowns */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border p-5">
              <h2 className="text-sm font-medium">Top Products</h2>
              {report.topProducts.length === 0 ? (
                <p className="py-6 text-xs text-muted-foreground">No sales yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border/70 text-xs">
                  {report.topProducts.map((p) => (
                    <li key={p.name} className="flex items-center justify-between py-2.5">
                      <span>
                        <span className="font-medium text-foreground">{p.name}</span>{" "}
                        <span className="text-muted-foreground">({p.units} units)</span>
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatMoneyMinor(p.revenueMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-border p-5">
              <h2 className="text-sm font-medium">Category & Payment Performance</h2>
              <div className="mt-3 space-y-4 text-xs">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                    By Category
                  </p>
                  {report.categoryBreakdown.length === 0 ? (
                    <p className="py-2 text-muted-foreground">No category sales yet.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-border/70">
                      {report.categoryBreakdown.map((c) => (
                        <li key={c.category} className="flex justify-between py-2">
                          <span>
                            {c.category} ({c.units} units)
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatMoneyMinor(c.revenueMinor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                    By Payment Method
                  </p>
                  {report.paymentBreakdown.length === 0 ? (
                    <p className="py-2 text-muted-foreground">No orders yet.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-border/70">
                      {report.paymentBreakdown.map((pm) => (
                        <li key={pm.method} className="flex justify-between py-2">
                          <span>
                            {pm.method} ({pm.orders})
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatMoneyMinor(pm.totalMinor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {report.couponImpact.length > 0 && (
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                      Coupon Impact
                    </p>
                    <ul className="mt-1 divide-y divide-border/70">
                      {report.couponImpact.map((cp) => (
                        <li key={cp.code} className="flex justify-between py-2">
                          <span className="font-mono">
                            {cp.code} ({cp.redemptions}×)
                          </span>
                          <span className="font-semibold tabular-nums">
                            -{formatMoneyMinor(cp.discountMinor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
