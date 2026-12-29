"use client";

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  Command,
  Download,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Plug,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Tag,
  Users,
  X,
} from "lucide-react";
import { Drip4Logo } from "@/components/drip4-mark";
import { AdminCmsPanel } from "@/components/admin/cms-panel";
import { AdminIntegrationsPanel } from "@/components/admin/integrations-panel";
import { AdminInventoryPanel } from "@/components/admin/inventory-panel";
import { AdminNotificationsPanel } from "@/components/admin/notifications-panel";
import { AdminOrdersPanel } from "@/components/admin/orders-panel";
import {
  AdminOverviewPanel,
  type OverviewPayload,
  type OverviewTargetTab,
} from "@/components/admin/overview-panel";
import { AdminProductsPanel } from "@/components/admin/products-panel";
import { AdminPromotionsPanel } from "@/components/admin/promotions-panel";
import { AdminReportsPanel } from "@/components/admin/reports-panel";
import { AdminReturnsPanel } from "@/components/admin/returns-panel";
import { AdminReviewsPanel } from "@/components/admin/reviews-panel";
import { AdminSettingsPanel } from "@/components/admin/settings-panel";
import { AdminStaffAuditPanel } from "@/components/admin/staff-audit-panel";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminStatusPill,
  AdminThemeContext,
  type AdminTheme,
  adminBtnPrimary,
  adminInputClass,
  adminTableWrapClass,
  adminTheadClass,
  triggerCsvDownload,
} from "@/components/admin/admin-ui";
import { formatMoneyMinor } from "@/lib/domain/money";

type AdminTab = "overview" | OverviewTargetTab;

interface MeResponse {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    mustChangePassword?: boolean;
    totpEnabled?: boolean;
  } | null;
  isStaff: boolean;
  permissions: string[];
  mustChangePassword?: boolean;
  mfaSetupRequired?: boolean;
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

interface NavItemConfig {
  id: AdminTab;
  label: string;
  group: "Workspace" | "Merchandising" | "Insights & Content" | "Platform";
  icon: React.ReactNode;
  show: boolean;
  badge?: number;
  badgeTone?: "neutral" | "warning" | "danger";
}

const THEME_STORAGE_KEY = "drip4-admin-theme";
const themeListeners = new Set<() => void>();

function subscribeAdminTheme(listener: () => void) {
  themeListeners.add(listener);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", listener);
  }
  return () => {
    themeListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", listener);
    }
  };
}

function getAdminThemeSnapshot(): AdminTheme {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "obsidian"
      ? "obsidian"
      : "daylight";
  } catch {
    return "daylight";
  }
}

function getAdminThemeServerSnapshot(): AdminTheme {
  return "daylight";
}

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function AdminShell() {
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const [tab, setTab] = React.useState<AdminTab>("overview");
  const theme = React.useSyncExternalStore(
    subscribeAdminTheme,
    getAdminThemeSnapshot,
    getAdminThemeServerSnapshot,
  );
  const [overview, setOverview] = React.useState<OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [customers, setCustomers] = React.useState<CustomerRow[]>([]);
  const [customerQuery, setCustomerQuery] = React.useState("");

  // Mobile drawer & Command Palette
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [paletteQuery, setPaletteQuery] = React.useState("");
  const [paletteActiveIdx, setPaletteActiveIdx] = React.useState(0);
  const paletteInputRef = React.useRef<HTMLInputElement | null>(null);

  // Admin Login form state
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [totpCode, setTotpCode] = React.useState("");
  const [mfaPrompt, setMfaPrompt] = React.useState(false);
  const [loginError, setLoginError] = React.useState<string | null>(null);
  const [loggingIn, setLoggingIn] = React.useState(false);

  // Forced first-login password change & production MFA setup state
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [securityError, setSecurityError] = React.useState<string | null>(null);
  const [securityBusy, setSecurityBusy] = React.useState(false);
  const [mfaSetupSecret, setMfaSetupSecret] = React.useState<string | null>(null);
  const [mfaSetupUri, setMfaSetupUri] = React.useState<string | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = React.useState("");

  const setTheme = React.useCallback((next: AdminTheme) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in private browsing
    }
    themeListeners.forEach((listener) => listener());
  }, []);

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
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.ok) {
        setOverview(await res.json());
      }
    } finally {
      setOverviewLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Load overview metrics once authenticated and security gates are cleared
  React.useEffect(() => {
    if (!me?.isStaff || me.mustChangePassword || me.mfaSetupRequired) return;
    let active = true;
    fetch("/api/admin/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) setOverview(data);
        setOverviewLoading(false);
      })
      .catch(() => {
        if (active) setOverviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [me?.isStaff, me?.mustChangePassword, me?.mfaSetupRequired, tab]);

  React.useEffect(() => {
    if (!me?.isStaff || me.mustChangePassword || me.mfaSetupRequired || tab !== "customers") return;
    let active = true;
    fetch("/api/admin/customers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setCustomers(data.customers ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [me?.isStaff, me?.mustChangePassword, me?.mfaSetupRequired, tab]);

  // Global Cmd/Ctrl + K shortcut for Admin Command Palette
  React.useEffect(() => {
    if (!me?.isStaff) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileNavOpen(false);
        setPaletteOpen((open) => {
          const next = !open;
          if (next) {
            setPaletteQuery("");
            setPaletteActiveIdx(0);
          }
          return next;
        });
      } else if (event.key === "Escape") {
        if (paletteOpen) {
          event.preventDefault();
          setPaletteOpen(false);
        } else if (mobileNavOpen) {
          event.preventDefault();
          setMobileNavOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [me?.isStaff, paletteOpen, mobileNavOpen]);

  React.useEffect(() => {
    if (!paletteOpen) return;
    const id = requestAnimationFrame(() => paletteInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [paletteOpen]);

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
    setMe({
      user: null,
      isStaff: false,
      permissions: [],
      mustChangePassword: false,
      mfaSetupRequired: false,
    });
  };

  const handleForcedPasswordChange = async (event: React.FormEvent) => {
    event.preventDefault();
    setSecurityError(null);
    if (newPassword !== confirmPassword) {
      setSecurityError("New password and confirmation do not match.");
      return;
    }
    setSecurityBusy(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityError(data.error || "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await loadMe();
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleBeginMfaSetup = async () => {
    setSecurityError(null);
    setSecurityBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "begin" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityError(data.error || "Could not start 2FA setup.");
        return;
      }
      setMfaSetupSecret(data.secret);
      setMfaSetupUri(data.otpAuthUri);
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleConfirmMfaSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    setSecurityError(null);
    setSecurityBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", code: mfaConfirmCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityError(data.error || "Invalid authenticator code.");
        return;
      }
      setMfaSetupSecret(null);
      setMfaSetupUri(null);
      setMfaConfirmCode("");
      await loadMe();
    } finally {
      setSecurityBusy(false);
    }
  };

  if (me === null) {
    return (
      <div
        data-admin-surface=""
        data-admin-theme={theme}
        className="flex min-h-svh items-center justify-center bg-background text-foreground"
      >
        <div className="flex flex-col items-center gap-4">
          <Drip4Logo compact />
          <div className="h-1 w-32 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-foreground" />
          </div>
          <p className="text-xs text-muted-foreground">Verifying studio session…</p>
        </div>
      </div>
    );
  }

  // Architectural Split-Screen Sign-In for DRIP 4 Staff
  if (!me.user || !me.isStaff) {
    return (
      <div
        data-admin-surface=""
        data-admin-theme="daylight"
        className="grid min-h-svh w-full bg-background text-foreground lg:grid-cols-12"
      >
        {/* Left Studio Monolith (Obsidian) */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[oklch(0.115_0.003_260)] p-10 text-[oklch(0.96_0.002_85)] lg:col-span-5 lg:flex xl:p-14">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 font-mono text-xs font-semibold tracking-tight">
                D4
              </span>
              <span className="text-xs font-medium tracking-[0.22em] text-white/90">
                DRIP 4 STUDIO
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] text-white/75">
              <span className="size-1.5 rounded-full bg-[oklch(0.73_0.13_156)]" />
              Operations Console
            </span>
          </div>

          <div className="my-auto py-12">
            <h2 className="max-w-[18ch] text-3xl font-medium leading-[1.15] tracking-[-0.03em] text-white xl:text-4xl">
              Direct control over every piece on the rail.
            </h2>
            <p className="mt-4 max-w-[42ch] text-sm leading-relaxed text-white/65">
              Manage garment inventory, verify bKash and Nagad references, dispatch Bangladesh
              couriers, and govern storefront CMS from one unified ledger.
            </p>

            {/* Real DRIP 4 Garment Silhouette Preview Strip */}
            <div className="mt-10 grid grid-cols-3 gap-3">
              {[
                { src: "/garments/black-full-sleeve/front.webp", label: "Adrenaline Sleeve" },
                { src: "/garments/chocolate-hoodie/front.webp", label: "Chocolate Hoodie" },
                { src: "/garments/blue-pullover-sweater/front.webp", label: "Blue Sweater" },
              ].map((piece) => (
                <div
                  key={piece.label}
                  className="flex flex-col items-center rounded-xl border border-white/10 bg-white/[0.06] p-3"
                >
                  <div className="flex h-28 w-full items-center justify-center">
                    <img
                      src={piece.src}
                      alt={piece.label}
                      className="h-full w-auto object-contain"
                    />
                  </div>
                  <span className="mt-2 truncate text-[11px] text-white/65">{piece.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[11px] text-white/55">
            <span>Role-Based Access Control · SQLite ACID Ledger</span>
            <span>BDT ৳ · Dhaka, BD</span>
          </div>
        </div>

        {/* Right Sign-in Form Canvas */}
        <div className="flex flex-col justify-between px-6 py-8 sm:px-10 lg:col-span-7 lg:px-16">
          <div className="flex items-center justify-between">
            <Drip4Logo compact />
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Storefront
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <div className="mx-auto my-auto w-full max-w-[380px] py-10">
            <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card shadow-[0_1px_2px_oklch(0_0_0/0.04)]">
              <Lock className="size-4 text-foreground" strokeWidth={1.7} />
            </div>
            <h1 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">
              Sign in to Store Admin
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Authenticate with a DRIP 4 staff account to access orders, catalog pricing, stock
              adjustments, and audit logs.
            </p>

            {me.user && !me.isStaff && (
              <div className="mt-5 rounded-xl border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--admin-danger)]">
                Signed in as <strong>{me.user.email}</strong> (customer). Staff role permissions are
                required for the operations console.
              </div>
            )}

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
                <label htmlFor="admin-login-email">Staff Email</label>
                <input
                  id="admin-login-email"
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@drip4.store"
                  className="h-10 rounded-lg border border-input bg-card px-3.5 text-sm text-foreground transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
                />
              </div>

              <div className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
                <label htmlFor="admin-login-password">Password</label>
                <div className="relative">
                  <input
                    id="admin-login-password"
                    required
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter staff password"
                    className="h-10 w-full rounded-lg border border-input bg-card pl-3.5 pr-10 text-sm text-foreground transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {mfaPrompt && (
                <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
                  6-Digit Authenticator Code (TOTP)
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="h-10 rounded-lg border border-foreground bg-card px-3.5 font-mono text-sm tracking-[0.2em] text-foreground focus:outline-none"
                  />
                </label>
              )}

              {loginError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
                >
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loggingIn}
                className="h-10 w-full rounded-lg bg-foreground text-sm font-medium text-background transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
              >
                {loggingIn ? "Verifying credentials…" : "Enter Store Admin"}
              </button>
            </form>
          </div>

          <p className="text-center text-[11px] text-muted-foreground lg:text-left">
            Protected by HTTP-only session cookies, CSRF protection, and immutable audit logging.
          </p>
        </div>
      </div>
    );
  }

  if (me.mustChangePassword) {
    return (
      <div
        data-admin-surface=""
        data-admin-theme={theme}
        className="flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground"
      >
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
          <Drip4Logo compact />
          <h1 className="mt-5 text-xl font-semibold tracking-tight">Set a new staff password</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            First-login security check for <strong>{me.user.email}</strong>. Choose a unique
            password with at least 12 characters.
          </p>
          <form onSubmit={handleForcedPasswordChange} className="mt-6 space-y-4">
            <label className="flex flex-col gap-1.5 text-xs font-medium">
              Current password
              <input
                required
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-10 rounded-lg border border-input bg-background px-3.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium">
              New password (min 12 characters)
              <input
                required
                minLength={12}
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 rounded-lg border border-input bg-background px-3.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium">
              Confirm new password
              <input
                required
                minLength={12}
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10 rounded-lg border border-input bg-background px-3.5 text-sm"
              />
            </label>
            {securityError && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
              >
                {securityError}
              </p>
            )}
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Sign out
              </button>
              <button
                type="submit"
                disabled={securityBusy}
                className="h-10 rounded-lg bg-foreground px-5 text-xs font-medium text-background disabled:opacity-50"
              >
                {securityBusy ? "Updating…" : "Save new password"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (me.mfaSetupRequired) {
    return (
      <div
        data-admin-surface=""
        data-admin-theme={theme}
        className="flex min-h-svh items-center justify-center bg-background px-6 py-12 text-foreground"
      >
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
          <Drip4Logo compact />
          <h1 className="mt-5 text-xl font-semibold tracking-tight">
            Enable two-step verification
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Production security requires an authenticator app (TOTP) for owner and admin accounts
            before opening the dashboard.
          </p>

          {!mfaSetupSecret ? (
            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Sign out
              </button>
              <button
                type="button"
                disabled={securityBusy}
                onClick={handleBeginMfaSetup}
                className="h-10 rounded-lg bg-foreground px-5 text-xs font-medium text-background disabled:opacity-50"
              >
                {securityBusy ? "Generating…" : "Generate authenticator secret"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmMfaSetup} className="mt-5 space-y-4">
              <div className="rounded-lg border border-border bg-[var(--admin-surface-subtle)] p-3.5 text-xs">
                <p className="font-medium text-foreground">Authenticator setup key</p>
                <p className="mt-1 break-all font-mono text-sm text-foreground">{mfaSetupSecret}</p>
                {mfaSetupUri && (
                  <p className="mt-2 break-all text-[11px] text-muted-foreground">{mfaSetupUri}</p>
                )}
              </div>
              <label className="flex flex-col gap-1.5 text-xs font-medium">
                Enter 6-digit code from your authenticator app
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={mfaConfirmCode}
                  onChange={(e) => setMfaConfirmCode(e.target.value)}
                  placeholder="123456"
                  className="h-10 rounded-lg border border-input bg-background px-3.5 font-mono text-sm tracking-[0.2em]"
                />
              </label>
              {securityError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
                >
                  {securityError}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Sign out
                </button>
                <button
                  type="submit"
                  disabled={securityBusy}
                  className="h-10 rounded-lg bg-foreground px-5 text-xs font-medium text-background disabled:opacity-50"
                >
                  {securityBusy ? "Verifying…" : "Confirm & continue"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const perms = new Set(me.permissions);
  const kpis = overview?.kpis;
  const openOrdersBadge = (kpis?.statusCounts?.pending ?? 0) + (kpis?.statusCounts?.processing ?? 0);

  const allNavItems: NavItemConfig[] = [
    {
      id: "overview",
      label: "Overview",
      group: "Workspace",
      icon: <LayoutDashboard className="size-4" strokeWidth={1.65} />,
      show: true,
    },
    {
      id: "orders",
      label: "Orders",
      group: "Workspace",
      icon: <ShoppingBag className="size-4" strokeWidth={1.65} />,
      show: perms.has("orders:read"),
      badge: openOrdersBadge > 0 ? openOrdersBadge : undefined,
      badgeTone: "warning",
    },
    {
      id: "returns",
      label: "Returns & Refunds",
      group: "Workspace",
      icon: <RotateCcw className="size-4" strokeWidth={1.65} />,
      show: perms.has("orders:read"),
      badge: kpis && (kpis.openReturnsCount ?? 0) > 0 ? kpis.openReturnsCount : undefined,
      badgeTone: "warning",
    },
    {
      id: "customers",
      label: "Customers",
      group: "Workspace",
      icon: <Users className="size-4" strokeWidth={1.65} />,
      show: perms.has("customers:read"),
    },
    {
      id: "products",
      label: "Products & CSV",
      group: "Merchandising",
      icon: <Package className="size-4" strokeWidth={1.65} />,
      show: perms.has("products:read"),
      badge: typeof kpis?.totalProducts === "number" ? kpis.totalProducts : undefined,
      badgeTone: "neutral",
    },
    {
      id: "inventory",
      label: "Inventory Ledger",
      group: "Merchandising",
      icon: <Boxes className="size-4" strokeWidth={1.65} />,
      show: perms.has("inventory:read"),
      badge: kpis && (kpis.lowStockCount ?? 0) > 0 ? kpis.lowStockCount : undefined,
      badgeTone: "danger",
    },
    {
      id: "promotions",
      label: "Coupons & Gift Cards",
      group: "Merchandising",
      icon: <Tag className="size-4" strokeWidth={1.65} />,
      show: perms.has("coupons:manage"),
    },
    {
      id: "reviews",
      label: "Reviews",
      group: "Merchandising",
      icon: <MessageSquare className="size-4" strokeWidth={1.65} />,
      show: perms.has("reviews:moderate"),
      badge: kpis && (kpis.pendingReviewsCount ?? 0) > 0 ? kpis.pendingReviewsCount : undefined,
      badgeTone: "warning",
    },
    {
      id: "reports",
      label: "Reports & Analytics",
      group: "Insights & Content",
      icon: <BarChart3 className="size-4" strokeWidth={1.65} />,
      show: perms.has("reports:read"),
    },
    {
      id: "cms",
      label: "CMS Pages",
      group: "Insights & Content",
      icon: <FileText className="size-4" strokeWidth={1.65} />,
      show: perms.has("cms:manage"),
    },
    {
      id: "notifications",
      label: "Notifications",
      group: "Platform",
      icon: <Bell className="size-4" strokeWidth={1.65} />,
      show: perms.has("settings:read"),
    },
    {
      id: "integrations",
      label: "API, Webhooks & Flags",
      group: "Platform",
      icon: <Plug className="size-4" strokeWidth={1.65} />,
      show: perms.has("integrations:manage"),
    },
    {
      id: "settings",
      label: "Store Settings",
      group: "Platform",
      icon: <Settings className="size-4" strokeWidth={1.65} />,
      show: perms.has("settings:read"),
    },
    {
      id: "staff",
      label: "Staff & Audit",
      group: "Platform",
      icon: <ShieldCheck className="size-4" strokeWidth={1.65} />,
      show: perms.has("staff:manage") || perms.has("audit:read"),
    },
  ];

  const navItems = allNavItems.filter((item) => item.show);
  const navGroups: NavItemConfig["group"][] = [
    "Workspace",
    "Merchandising",
    "Insights & Content",
    "Platform",
  ];
  const activeNavItem = navItems.find((n) => n.id === tab) ?? navItems[0];
  const canAccessTab = (target: OverviewTargetTab) => navItems.some((n) => n.id === target);

  // Command palette entries (navigation + quick actions)
  const paletteActions = [
    ...navItems.map((item) => ({
      id: `nav-${item.id}`,
      label: item.label,
      meta: item.group,
      icon: item.icon,
      run: () => {
        setTab(item.id);
        setPaletteOpen(false);
      },
    })),
    {
      id: "act-theme",
      label: theme === "daylight" ? "Switch to Dark Obsidian Studio" : "Switch to Daylight Gallery Studio",
      meta: "Appearance",
      icon: theme === "daylight" ? <Moon className="size-4" /> : <Sun className="size-4" />,
      run: () => {
        setTheme(theme === "daylight" ? "obsidian" : "daylight");
        setPaletteOpen(false);
      },
    },
    {
      id: "act-refresh",
      label: "Refresh Live Store Metrics",
      meta: "Action",
      icon: <RefreshCw className="size-4" />,
      run: () => {
        void loadOverview();
        setPaletteOpen(false);
      },
    },
    ...(perms.has("products:read")
      ? [
          {
            id: "act-csv",
            label: "Export Product Catalog CSV",
            meta: "Download",
            icon: <Download className="size-4" />,
            run: () => {
              triggerCsvDownload("/api/admin/products/csv", "drip4-products.csv");
              setPaletteOpen(false);
            },
          },
        ]
      : []),
    {
      id: "act-store",
      label: "Open Live DRIP 4 Storefront",
      meta: "External",
      icon: <ArrowUpRight className="size-4" />,
      run: () => {
        window.open("/", "_blank", "noopener,noreferrer");
        setPaletteOpen(false);
      },
    },
  ];

  const filteredPalette = paletteActions.filter((entry) =>
    `${entry.label} ${entry.meta}`.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

  const filteredCustomers = customers.filter((c) =>
    `${c.fullName} ${c.email} ${c.phone ?? ""}`
      .toLowerCase()
      .includes(customerQuery.trim().toLowerCase()),
  );

  const syncedTimeLabel = overview?.generatedAt
    ? new Date(overview.generatedAt).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const renderSidebarNav = (onSelect?: () => void) => (
    <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {navGroups.map((group) => {
        const groupItems = navItems.filter((item) => item.group === group);
        if (groupItems.length === 0) return null;
        return (
          <div key={group}>
            <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
              {group}
            </p>
            <div className="space-y-0.5">
              {groupItems.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setTab(item.id);
                      onSelect?.();
                    }}
                    className={`group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border border-border bg-card text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.05)]"
                        : "border border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={
                          active
                            ? "text-foreground"
                            : "text-muted-foreground/80 transition-colors group-hover:text-foreground"
                        }
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums ${
                          item.badgeTone === "danger"
                            ? "bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]"
                            : item.badgeTone === "warning"
                              ? "bg-[var(--admin-warning-soft)] text-[var(--admin-warning)]"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderOperatorDock = () => (
    <div className="border-t border-border/80 px-3 py-3">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-card px-2.5 py-2 shadow-[0_1px_2px_oklch(0_0_0/0.03)]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground text-[11px] font-semibold text-background">
            {initialsFor(me.user?.fullName ?? "D4")}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">{me.user?.fullName}</p>
            <p className="truncate text-[10px] capitalize text-muted-foreground">
              {me.user?.role.replace(/_/g, " ")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          title="Sign out"
          aria-label="Sign out of Admin"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LogOut className="size-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <AdminThemeContext.Provider value={{ theme, setTheme }}>
      <div
        data-admin-surface=""
        data-admin-theme={theme}
        className="flex min-h-svh w-full bg-background text-foreground transition-colors duration-200"
      >
        {/* Fixed Desktop Architectural Sidebar Rail */}
        <aside className="sticky top-0 hidden h-svh w-[256px] shrink-0 flex-col border-r border-border bg-[var(--admin-rail)] lg:flex">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border/80 px-4">
            <button
              type="button"
              onClick={() => setTab("overview")}
              className="inline-flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Drip4Logo compact />
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Store
              <ArrowUpRight className="size-3" />
            </Link>
          </div>

          {renderSidebarNav()}
          {renderOperatorDock()}
        </aside>

        {/* Main Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky Top Command & Utility Bar */}
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open admin navigation"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-foreground lg:hidden"
              >
                <Menu className="size-4" />
              </button>

              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="hidden text-muted-foreground sm:inline">
                  {activeNavItem?.group}
                </span>
                <span aria-hidden="true" className="hidden text-muted-foreground/50 sm:inline">
                  /
                </span>
                <span className="truncate font-semibold text-foreground">
                  {activeNavItem?.label}
                </span>
              </div>

              <span className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] text-muted-foreground md:inline-flex">
                <span className="size-1.5 rounded-full bg-[var(--admin-positive)]" />
                <span className="tabular-nums">
                  BDT ৳{syncedTimeLabel ? ` · ${syncedTimeLabel}` : ""}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Command Palette Trigger */}
              <button
                type="button"
                onClick={() => {
                  setPaletteQuery("");
                  setPaletteActiveIdx(0);
                  setPaletteOpen(true);
                }}
                className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-xs text-muted-foreground transition-colors hover:border-[var(--admin-border-strong)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-52 sm:justify-between"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Search className="size-3.5 shrink-0" />
                  <span className="hidden sm:inline">Jump to…</span>
                </span>
                <kbd className="hidden rounded border border-border bg-[var(--admin-surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
                  ⌘K
                </kbd>
              </button>

              {/* Daylight / Dark Obsidian Toggle */}
              <button
                type="button"
                onClick={() => setTheme(theme === "daylight" ? "obsidian" : "daylight")}
                aria-label={
                  theme === "daylight"
                    ? "Switch to Dark Obsidian theme"
                    : "Switch to Daylight Gallery theme"
                }
                title={theme === "daylight" ? "Switch to Obsidian Dark" : "Switch to Daylight"}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {theme === "daylight" ? (
                  <>
                    <Moon className="size-3.5 text-muted-foreground" />
                    <span className="hidden md:inline">Obsidian</span>
                  </>
                ) : (
                  <>
                    <Sun className="size-3.5 text-muted-foreground" />
                    <span className="hidden md:inline">Daylight</span>
                  </>
                )}
              </button>

              {/* Live Data Refresh */}
              <button
                type="button"
                onClick={() => void loadOverview()}
                disabled={refreshing}
                aria-label="Refresh live store data"
                title="Refresh live store data"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
              </button>
            </div>
          </header>

          {/* Primary Workspace Body */}
          <main className="mx-auto w-full max-w-[1440px] min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {tab === "overview" && (
              <div className="space-y-6">
                <AdminPageHeader
                  title="Store Overview"
                  description="Live financial ledger, garment stock levels, fulfillment queue, and system readiness across DRIP 4."
                  actions={
                    <>
                      {perms.has("products:read") && (
                        <button
                          type="button"
                          onClick={() =>
                            triggerCsvDownload("/api/admin/products/csv", "drip4-products.csv")
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          <Download className="size-3.5" />
                          Export CSV
                        </button>
                      )}
                      {perms.has("products:write") && (
                        <button
                          type="button"
                          onClick={() => setTab("products")}
                          className={adminBtnPrimary}
                        >
                          <Package className="size-3.5" />
                          Manage Catalog
                        </button>
                      )}
                    </>
                  }
                />
                <AdminOverviewPanel
                  overview={overview}
                  loading={overviewLoading}
                  onNavigate={(nextTab) => setTab(nextTab)}
                  canAccess={canAccessTab}
                />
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
                <AdminPageHeader
                  title="Customers"
                  description="Registered shoppers and guest checkout buyers with authoritative order history and lifetime spend."
                  actions={
                    <input
                      type="search"
                      value={customerQuery}
                      onChange={(e) => setCustomerQuery(e.target.value)}
                      placeholder="Search name, email, or phone…"
                      className={`${adminInputClass} w-56`}
                    />
                  }
                />

                {filteredCustomers.length === 0 ? (
                  <AdminEmptyState
                    icon={<Users className="size-5" />}
                    title={customers.length === 0 ? "No customers recorded yet" : "No matching customers"}
                    description={
                      customers.length === 0
                        ? "Customer profiles populate automatically when shoppers register at /account or complete checkout."
                        : "Try clearing your search filter to see all recorded buyers."
                    }
                  />
                ) : (
                  <div className={adminTableWrapClass}>
                    <table className="w-full text-left text-xs">
                      <thead className={adminTheadClass}>
                        <tr>
                          <th className="px-4 py-3">Customer</th>
                          <th className="px-4 py-3">Phone</th>
                          <th className="px-4 py-3">Account</th>
                          <th className="px-4 py-3">Orders</th>
                          <th className="px-4 py-3 text-right">Lifetime Spend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/75">
                        {filteredCustomers.map((c) => (
                          <tr key={c.email} className="transition-colors hover:bg-muted/35">
                            <td className="px-4 py-3">
                              <p className="font-medium text-foreground">{c.fullName}</p>
                              <p className="text-[11px] text-muted-foreground">{c.email}</p>
                            </td>
                            <td className="px-4 py-3 tabular-nums text-muted-foreground">
                              {c.phone ?? "—"}
                            </td>
                            <td className="px-4 py-3">
                              <AdminStatusPill
                                label={c.registered ? "Registered" : "Guest"}
                                tone={c.registered ? "positive" : "neutral"}
                              />
                            </td>
                            <td className="px-4 py-3 font-medium tabular-nums">{c.orderCount}</td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                              {formatMoneyMinor(c.totalSpentMinor)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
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

        {/* Mobile Navigation Drawer Portal */}
        {mobileNavOpen &&
          createPortal(
            <div
              data-admin-surface=""
              data-admin-theme={theme}
              role="dialog"
              aria-modal="true"
              aria-label="Admin navigation"
              className="fixed inset-0 z-50 flex lg:hidden"
            >
              <div
                aria-hidden="true"
                onClick={() => setMobileNavOpen(false)}
                className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
              />
              <div className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-border bg-[var(--admin-rail)] text-foreground shadow-2xl">
                <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
                  <Drip4Logo compact />
                  <button
                    type="button"
                    aria-label="Close navigation"
                    onClick={() => setMobileNavOpen(false)}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {renderSidebarNav(() => setMobileNavOpen(false))}
                {renderOperatorDock()}
              </div>
            </div>,
            document.body,
          )}

        {/* Admin Command Palette Portal (Cmd/Ctrl + K) */}
        {paletteOpen &&
          createPortal(
            <div
              data-admin-surface=""
              data-admin-theme={theme}
              role="dialog"
              aria-modal="true"
              aria-label="Admin command palette"
              className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
            >
              <div
                aria-hidden="true"
                onClick={() => setPaletteOpen(false)}
                className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
              />
              <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-[0_24px_64px_-12px_oklch(0_0_0/0.35)]">
                <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
                  <Command className="size-4 shrink-0 text-muted-foreground" />
                  <input
                    ref={paletteInputRef}
                    type="text"
                    value={paletteQuery}
                    onChange={(e) => {
                      setPaletteQuery(e.target.value);
                      setPaletteActiveIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setPaletteActiveIdx((i) =>
                          filteredPalette.length ? (i + 1) % filteredPalette.length : 0,
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setPaletteActiveIdx((i) =>
                          filteredPalette.length
                            ? (i - 1 + filteredPalette.length) % filteredPalette.length
                            : 0,
                        );
                      } else if (e.key === "Enter" && filteredPalette[paletteActiveIdx]) {
                        e.preventDefault();
                        filteredPalette[paletteActiveIdx].run();
                      }
                    }}
                    placeholder="Jump to module, toggle theme, or run action…"
                    className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(false)}
                    className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    ESC
                  </button>
                </div>

                <ul className="max-h-80 overflow-y-auto p-1.5">
                  {filteredPalette.length === 0 ? (
                    <li className="px-3 py-8 text-center text-xs text-muted-foreground">
                      No matching commands for &ldquo;{paletteQuery}&rdquo;.
                    </li>
                  ) : (
                    filteredPalette.map((entry, idx) => {
                      const highlighted = idx === paletteActiveIdx;
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            onMouseEnter={() => setPaletteActiveIdx(idx)}
                            onClick={entry.run}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                              highlighted
                                ? "bg-muted text-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 font-medium text-foreground">
                              <span className="text-muted-foreground">{entry.icon}</span>
                              {entry.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground">{entry.meta}</span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            </div>,
            document.body,
          )}
      </div>
    </AdminThemeContext.Provider>
  );
}
