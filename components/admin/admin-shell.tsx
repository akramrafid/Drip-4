"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  FileText,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  Plug,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Users,
} from "lucide-react";
import { Drip4Logo } from "@/components/drip4-mark";
import { AdminCmsPanel } from "@/components/admin/cms-panel";
import { AdminIntegrationsPanel } from "@/components/admin/integrations-panel";
import { AdminInventoryPanel } from "@/components/admin/inventory-panel";
import { AdminNotificationsPanel } from "@/components/admin/notifications-panel";
import { AdminOrdersPanel } from "@/components/admin/orders-panel";
import { AdminProductsPanel } from "@/components/admin/products-panel";
import { AdminPromotionsPanel } from "@/components/admin/promotions-panel";
import { AdminReportsPanel } from "@/components/admin/reports-panel";
import { AdminReturnsPanel } from "@/components/admin/returns-panel";
import { AdminReviewsPanel } from "@/components/admin/reviews-panel";
import { AdminSettingsPanel } from "@/components/admin/settings-panel";
import { AdminStaffAuditPanel } from "@/components/admin/staff-audit-panel";
import { formatMoneyMinor } from "@/lib/domain/money";

type AdminTab =
  | "overview"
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

interface MeResponse {
  user: { id: string; email: string; fullName: string; role: string } | null;
  isStaff: boolean;
  permissions: string[];
}

interface OverviewData {
  kpis: {
    todaySalesMinor: number;
    grossSalesMinor: number;
    paidRevenueMinor: number;
    averageOrderValueMinor: number;
    publishedProducts: number;
    totalProducts: number;
    totalCustomers: number;
    lowStockCount: number;
    statusCounts: {
      total: number;
      pending: number;
      processing: number;
      completed: number;
      cancelled: number;
      refunded: number;
    };
  };
  lowStockVariants: {
    variantId: string;
    sku: string;
    size: string;
    stockQuantity: number;
    productName: string;
  }[];
  topProducts: { name: string; units: number; revenueMinor: number }[];
  recentOrders: {
    id: string;
    orderNumber: string;
    customerName: string;
    status: string;
    paymentStatus: string;
    totalMinor: number;
    createdAt: string;
  }[];
}

interface CustomerRow {
  email: string;
  fullName: string;
  phone: string | null;
  registered: boolean;
  orderCount: number;
  totalSpentMinor: number;
  lastOrderAt: string | null;
}

export function AdminShell() {
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const [tab, setTab] = React.useState<AdminTab>("overview");
  const [overview, setOverview] = React.useState<OverviewData | null>(null);
  const [customers, setCustomers] = React.useState<CustomerRow[]>([]);

  // Admin Login form state
  const [email, setEmail] = React.useState("admin@drip4.store");
  const [password, setPassword] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [mfaPrompt, setMfaPrompt] = React.useState(false);
  const [loginError, setLoginError] = React.useState<string | null>(null);
  const [loggingIn, setLoggingIn] = React.useState(false);

  const loadMe = React.useCallback(async () => {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as MeResponse;
      setMe(data);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setMe(data as MeResponse);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = React.useCallback(async () => {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (res.ok) {
      setOverview(await res.json());
    }
  }, []);

  React.useEffect(() => {
    if (!me?.isStaff) return;
    let active = true;
    if (tab === "overview") {
      fetch("/api/admin/overview", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (active && data) setOverview(data);
        })
        .catch(() => {});
    } else if (tab === "customers") {
      fetch("/api/admin/customers", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (active && data) setCustomers(data.customers ?? []);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [me?.isStaff, tab]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          totpCode: totpCode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.mfaRequired) setMfaPrompt(true);
        setLoginError(data.error || "Sign in failed.");
        return;
      }
      setPassword("");
      setTotpCode("");
      setMfaPrompt(false);
      await loadMe();
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMe({ user: null, isStaff: false, permissions: [] });
  };

  if (me === null) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background text-sm text-muted-foreground">
        Checking admin session…
      </div>
    );
  }

  if (!me.user || !me.isStaff) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-background p-8 shadow-sm">
          <div className="flex justify-center">
            <Drip4Logo />
          </div>
          <h1 className="mt-6 text-center text-xl font-medium tracking-tight">
            Store Control Center
          </h1>
          <p className="mt-1.5 text-center text-xs text-muted-foreground">
            Sign in with a DRIP 4 staff account to manage products, inventory, orders, and store
            settings.
          </p>

          {me.user && !me.isStaff && (
            <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Signed in as {me.user.email} (customer). Staff role required.
            </p>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Staff Email
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-foreground focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Password
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-foreground focus:outline-none"
              />
            </label>
            {mfaPrompt && (
              <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
                6-Digit Authenticator Code
                <input
                  required
                  inputMode="numeric"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="h-10 rounded-xl border border-foreground bg-background px-3 font-mono text-sm tracking-widest text-foreground"
                />
              </label>
            )}
            {loginError && (
              <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="h-10 w-full rounded-full bg-foreground text-sm font-medium text-background disabled:opacity-50"
            >
              {loggingIn ? "Signing in…" : "Sign in to Admin"}
            </button>
          </form>

          <div className="mt-6 border-t border-border/70 pt-4 text-center">
            <Link href="/" className="text-xs text-muted-foreground hover:text-foreground">
              Return to DRIP 4 storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const perms = new Set(me.permissions);
  const allNavItems: { id: AdminTab; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard className="size-4" />, show: true },
    {
      id: "products",
      label: "Products & CSV",
      icon: <Package className="size-4" />,
      show: perms.has("products:read"),
    },
    {
      id: "inventory",
      label: "Inventory",
      icon: <Boxes className="size-4" />,
      show: perms.has("inventory:read"),
    },
    {
      id: "orders",
      label: "Orders",
      icon: <ShoppingBag className="size-4" />,
      show: perms.has("orders:read"),
    },
    {
      id: "returns",
      label: "Returns & Refunds",
      icon: <RotateCcw className="size-4" />,
      show: perms.has("orders:read"),
    },
    {
      id: "promotions",
      label: "Coupons & Gift Cards",
      icon: <Tag className="size-4" />,
      show: perms.has("coupons:manage"),
    },
    {
      id: "reports",
      label: "Reports & Analytics",
      icon: <BarChart3 className="size-4" />,
      show: perms.has("reports:read"),
    },
    {
      id: "reviews",
      label: "Reviews",
      icon: <MessageSquare className="size-4" />,
      show: perms.has("reviews:moderate"),
    },
    {
      id: "cms",
      label: "CMS Pages",
      icon: <FileText className="size-4" />,
      show: perms.has("cms:manage"),
    },
    {
      id: "customers",
      label: "Customers",
      icon: <Users className="size-4" />,
      show: perms.has("customers:read"),
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: <Bell className="size-4" />,
      show: perms.has("settings:read"),
    },
    {
      id: "integrations",
      label: "API, Webhooks & Flags",
      icon: <Plug className="size-4" />,
      show: perms.has("integrations:manage"),
    },
    {
      id: "settings",
      label: "Store Settings",
      icon: <Settings className="size-4" />,
      show: perms.has("settings:read"),
    },
    {
      id: "staff",
      label: "Staff & Audit",
      icon: <ShieldCheck className="size-4" />,
      show: perms.has("staff:manage") || perms.has("audit:read"),
    },
  ];
  const navItems = allNavItems.filter((item) => item.show);

  return (
    <div className="flex min-h-svh w-full flex-col bg-background text-foreground lg:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-b border-border bg-muted/20 lg:w-64 lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center justify-between border-b border-border/70 px-5">
          <Drip4Logo compact />
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            Store
            <ArrowUpRight className="size-3" />
          </Link>
        </div>

        <nav className="flex flex-row gap-1 overflow-x-auto p-3 lg:flex-1 lg:flex-col">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden border-t border-border/70 p-4 lg:block">
          <p className="truncate text-xs font-medium text-foreground">{me.user.fullName}</p>
          <p className="truncate text-[11px] capitalize text-muted-foreground">
            {me.user.role.replace("_", " ")}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 lg:p-10">
        {tab === "overview" && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h1 className="text-2xl font-medium tracking-tight">Store Overview</h1>
                <p className="mt-1 text-xs text-muted-foreground">
                  Live figures computed directly from DRIP 4 orders, payments, and inventory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOverview()}
                className="rounded-full border border-border px-4 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Refresh live data
              </button>
            </div>

            {overview && (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    {
                      label: "Today's Gross Sales",
                      value: formatMoneyMinor(overview.kpis.todaySalesMinor),
                      sub: `${overview.kpis.statusCounts.total} total orders`,
                    },
                    {
                      label: "Total Gross Sales",
                      value: formatMoneyMinor(overview.kpis.grossSalesMinor),
                      sub: `Paid revenue: ${formatMoneyMinor(overview.kpis.paidRevenueMinor)}`,
                    },
                    {
                      label: "Average Order Value",
                      value: formatMoneyMinor(overview.kpis.averageOrderValueMinor),
                      sub: `${overview.kpis.statusCounts.pending} pending · ${overview.kpis.statusCounts.processing} processing`,
                    },
                    {
                      label: "Active Catalog",
                      value: `${overview.kpis.publishedProducts} / ${overview.kpis.totalProducts}`,
                      sub: `${overview.kpis.lowStockCount} low-stock variants`,
                    },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-2xl border border-border p-5">
                      <p className="text-xs text-muted-foreground">{stat.label}</p>
                      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
                        {stat.value}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{stat.sub}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-border p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-medium">Recent Orders</h2>
                      <button
                        type="button"
                        onClick={() => setTab("orders")}
                        className="text-xs text-muted-foreground underline hover:text-foreground"
                      >
                        Manage all
                      </button>
                    </div>
                    {overview.recentOrders.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        No orders yet. Place a test order at /checkout to see live metrics.
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-border/70 text-xs">
                        {overview.recentOrders.map((o) => (
                          <li key={o.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <p className="font-medium text-foreground">{o.orderNumber}</p>
                              <p className="text-muted-foreground">
                                {o.customerName} · {o.status.replace(/_/g, " ")}
                              </p>
                            </div>
                            <span className="font-semibold tabular-nums">
                              {formatMoneyMinor(o.totalMinor)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl border border-border p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-medium">Low-Stock Alerts</h2>
                      <button
                        type="button"
                        onClick={() => setTab("inventory")}
                        className="text-xs text-muted-foreground underline hover:text-foreground"
                      >
                        Open ledger
                      </button>
                    </div>
                    {overview.lowStockVariants.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        All active size variants are above their low-stock threshold.
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-border/70 text-xs">
                        {overview.lowStockVariants.slice(0, 6).map((v) => (
                          <li key={v.variantId} className="flex items-center justify-between py-2.5">
                            <div>
                              <p className="font-medium text-foreground">
                                {v.productName} ({v.size})
                              </p>
                              <p className="text-muted-foreground">{v.sku}</p>
                            </div>
                            <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-destructive">
                              <AlertTriangle className="size-3.5" />
                              {v.stockQuantity} left
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === "products" && <AdminProductsPanel canWrite={perms.has("products:write")} />}
        {tab === "inventory" && <AdminInventoryPanel canWrite={perms.has("inventory:write")} />}
        {tab === "orders" && (
          <AdminOrdersPanel
            canWrite={perms.has("orders:write")}
            canRefund={perms.has("orders:refund")}
          />
        )}
        {tab === "returns" && <AdminReturnsPanel canRefund={perms.has("orders:refund")} />}
        {tab === "promotions" && <AdminPromotionsPanel />}
        {tab === "reports" && <AdminReportsPanel />}
        {tab === "reviews" && <AdminReviewsPanel />}
        {tab === "cms" && <AdminCmsPanel />}
        {tab === "notifications" && (
          <AdminNotificationsPanel canWrite={perms.has("settings:write")} />
        )}
        {tab === "integrations" && <AdminIntegrationsPanel />}

        {tab === "customers" && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">Customers</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Registered customers and guest checkout buyers with lifetime spend.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/35 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Orders</th>
                    <th className="px-4 py-3 text-right">Lifetime Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-xs text-muted-foreground">
                        No customers recorded yet.
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => (
                      <tr key={c.email}>
                        <td className="px-4 py-3">
                          <p className="font-medium">{c.fullName}</p>
                          <p className="text-xs text-muted-foreground">{c.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{c.phone ?? "—"}</td>
                        <td className="px-4 py-3 text-xs">
                          {c.registered ? "Registered" : "Guest"}
                        </td>
                        <td className="px-4 py-3 tabular-nums">{c.orderCount}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatMoneyMinor(c.totalSpentMinor)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "settings" && <AdminSettingsPanel canWrite={perms.has("settings:write")} />}
        {tab === "staff" && (
          <AdminStaffAuditPanel
            canManageStaff={perms.has("staff:manage")}
            canReadAudit={perms.has("audit:read")}
          />
        )}
      </main>
    </div>
  );
}
