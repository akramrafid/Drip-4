"use client";

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
  ChevronDown,
  Command,
  Download,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Package,
  Palette,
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
import { Drip4Logo, Drip4Mark } from "@/components/drip4-mark";
import { AdminCmsPanel } from "@/components/admin/cms-panel";
import {
  CB_BACK,
  CB_EXPO,
  CORBEL_PALETTES,
  CorbelPillTabs,
  CorbelRiseTitle,
  type CorbelAdminPalette,
  type CorbelPillTabItem,
} from "@/components/admin/corbel-primitives";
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
  adminInputClass,
  adminTableWrapClass,
  adminTheadClass,
  triggerCsvDownload,
} from "@/components/admin/admin-ui";
import { formatMoneyMinor } from "@/lib/domain/money";
import "@/styles/admin-corbel.css";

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
  shortLabel: string;
  group: "Workspace" | "Merchandising" | "Insights & Content" | "Platform";
  icon: React.ReactNode;
  show: boolean;
  badge?: number;
  badgeTone?: "neutral" | "warning" | "danger";
}

const THEME_STORAGE_KEY = "drip4-admin-theme";
const PALETTE_STORAGE_KEY = "drip4-admin-palette";
const themeListeners = new Set<() => void>();
const paletteListeners = new Set<() => void>();

function subscribeAdminTheme(listener: () => void) {
  themeListeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", listener);
  return () => {
    themeListeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", listener);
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

function subscribeAdminPalette(listener: () => void) {
  paletteListeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", listener);
  return () => {
    paletteListeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", listener);
  };
}

function getAdminPaletteSnapshot(): CorbelAdminPalette {
  try {
    const val = window.localStorage.getItem(PALETTE_STORAGE_KEY);
    if (val === "pastel" || val === "ocean" || val === "sage") return val;
    return "mono";
  } catch {
    return "mono";
  }
}

function getAdminPaletteServerSnapshot(): CorbelAdminPalette {
  return "mono";
}

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const PRIMARY_TAB_ORDER: AdminTab[] = [
  "overview",
  "orders",
  "products",
  "inventory",
  "customers",
  "reports",
];

export function AdminShell() {
  const reduce = useReducedMotion();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const [tab, setTab] = React.useState<AdminTab>("overview");
  const theme = React.useSyncExternalStore(
    subscribeAdminTheme,
    getAdminThemeSnapshot,
    getAdminThemeServerSnapshot,
  );
  const corbelPalette = React.useSyncExternalStore(
    subscribeAdminPalette,
    getAdminPaletteSnapshot,
    getAdminPaletteServerSnapshot,
  );
  const [overview, setOverview] = React.useState<OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [customers, setCustomers] = React.useState<CustomerRow[]>([]);
  const [customerQuery, setCustomerQuery] = React.useState("");

  // Navigation popovers, mobile sheet, palette picker & Command Palette
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [paletteMenuOpen, setPaletteMenuOpen] = React.useState(false);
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
      // Ignore private browsing storage restrictions
    }
    themeListeners.forEach((listener) => listener());
  }, []);

  const setCorbelPalette = React.useCallback((next: CorbelAdminPalette) => {
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    paletteListeners.forEach((listener) => listener());
  }, []);

  // Corbel circular view-transition theme toggle
  const toggleThemeAnimated = React.useCallback(
    (trigger?: HTMLElement | null) => {
      const next: AdminTheme = theme === "daylight" ? "obsidian" : "daylight";
      const flip = () => setTheme(next);
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      if (!doc.startViewTransition || reduce || !trigger) {
        flip();
        return;
      }
      const r = trigger.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const end = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      doc
        .startViewTransition(flip)
        .ready.then(() => {
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
            {
              duration: 580,
              easing: "cubic-bezier(.65,0,.35,1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {});
    },
    [theme, reduce, setTheme],
  );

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
      if (res.ok) setOverview(await res.json());
    } finally {
      setOverviewLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  // Global Cmd/Ctrl + K shortcut & Escape dismissal
  React.useEffect(() => {
    if (!me?.isStaff) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileNavOpen(false);
        setMoreMenuOpen(false);
        setPaletteMenuOpen(false);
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
        } else if (moreMenuOpen) {
          setMoreMenuOpen(false);
        } else if (paletteMenuOpen) {
          setPaletteMenuOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [me?.isStaff, paletteOpen, mobileNavOpen, moreMenuOpen, paletteMenuOpen]);

  // Close top popovers on outside click
  React.useEffect(() => {
    if (!moreMenuOpen && !paletteMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (moreMenuOpen && !target?.closest("[data-cb-more]")) setMoreMenuOpen(false);
      if (paletteMenuOpen && !target?.closest("[data-cb-pal]")) setPaletteMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [moreMenuOpen, paletteMenuOpen]);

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
        data-corbel-palette={corbelPalette}
        className="cb-admin flex min-h-svh items-center justify-center"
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
            <span>BDT ৳ · Sylhet, BD</span>
          </div>
        </div>

        <div className="flex flex-col justify-between px-6 py-8 sm:px-10 lg:col-span-7 lg:px-16">
          <div className="flex items-center justify-between">
            <Drip4Logo compact />
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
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
                  className="h-10 rounded-xl border border-input bg-card px-3.5 text-sm text-foreground transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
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
                    className="h-10 w-full rounded-xl border border-input bg-card pl-3.5 pr-10 text-sm text-foreground transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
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
                    className="h-10 rounded-xl border border-foreground bg-card px-3.5 font-mono text-sm tracking-[0.2em] text-foreground focus:outline-none"
                  />
                </label>
              )}

              {loginError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
                >
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loggingIn}
                className="h-10 w-full rounded-full bg-foreground text-sm font-medium text-background transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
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
        data-corbel-palette={corbelPalette}
        className="cb-admin flex min-h-svh items-center justify-center px-6 py-12"
      >
        <div className="cb-pane w-full max-w-md p-8">
          <Drip4Logo compact />
          <h1 className="mt-5 text-xl font-semibold tracking-tight">Set a new staff password</h1>
          <p className="cb-muted mt-1.5 text-xs leading-relaxed">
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
                className="h-10 rounded-xl border border-input bg-card px-3.5 text-sm"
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
                className="h-10 rounded-xl border border-input bg-card px-3.5 text-sm"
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
                className="h-10 rounded-xl border border-input bg-card px-3.5 text-sm"
              />
            </label>
            {securityError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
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
                className="cb-btn cb-btn-ink disabled:opacity-50"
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
        data-corbel-palette={corbelPalette}
        className="cb-admin flex min-h-svh items-center justify-center px-6 py-12"
      >
        <div className="cb-pane w-full max-w-md p-8">
          <Drip4Logo compact />
          <h1 className="mt-5 text-xl font-semibold tracking-tight">
            Enable two-step verification
          </h1>
          <p className="cb-muted mt-1.5 text-xs leading-relaxed">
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
                className="cb-btn cb-btn-ink disabled:opacity-50"
              >
                {securityBusy ? "Generating…" : "Generate authenticator secret"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmMfaSetup} className="mt-5 space-y-4">
              <div className="cb-well rounded-xl p-3.5 text-xs">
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
                  className="h-10 rounded-xl border border-input bg-card px-3.5 font-mono text-sm tracking-[0.2em]"
                />
              </label>
              {securityError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--admin-danger)]"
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
                  className="cb-btn cb-btn-ink disabled:opacity-50"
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
      shortLabel: "Overview",
      group: "Workspace",
      icon: <LayoutGrid className="size-4" strokeWidth={1.7} />,
      show: true,
    },
    {
      id: "orders",
      label: "Orders",
      shortLabel: "Orders",
      group: "Workspace",
      icon: <ShoppingBag className="size-4" strokeWidth={1.7} />,
      show: perms.has("orders:read"),
      badge: openOrdersBadge > 0 ? openOrdersBadge : undefined,
      badgeTone: "warning",
    },
    {
      id: "returns",
      label: "Returns & Refunds",
      shortLabel: "Returns",
      group: "Workspace",
      icon: <RotateCcw className="size-4" strokeWidth={1.7} />,
      show: perms.has("orders:read"),
      badge: kpis && (kpis.openReturnsCount ?? 0) > 0 ? kpis.openReturnsCount : undefined,
      badgeTone: "warning",
    },
    {
      id: "customers",
      label: "Customers",
      shortLabel: "Customers",
      group: "Workspace",
      icon: <Users className="size-4" strokeWidth={1.7} />,
      show: perms.has("customers:read"),
    },
    {
      id: "products",
      label: "Products & CSV",
      shortLabel: "Products",
      group: "Merchandising",
      icon: <Package className="size-4" strokeWidth={1.7} />,
      show: perms.has("products:read"),
      badge: typeof kpis?.totalProducts === "number" ? kpis.totalProducts : undefined,
      badgeTone: "neutral",
    },
    {
      id: "inventory",
      label: "Inventory Ledger",
      shortLabel: "Inventory",
      group: "Merchandising",
      icon: <Boxes className="size-4" strokeWidth={1.7} />,
      show: perms.has("inventory:read"),
      badge: kpis && (kpis.lowStockCount ?? 0) > 0 ? kpis.lowStockCount : undefined,
      badgeTone: "danger",
    },
    {
      id: "promotions",
      label: "Coupons & Gift Cards",
      shortLabel: "Promotions",
      group: "Merchandising",
      icon: <Tag className="size-4" strokeWidth={1.7} />,
      show: perms.has("coupons:manage"),
    },
    {
      id: "reviews",
      label: "Reviews",
      shortLabel: "Reviews",
      group: "Merchandising",
      icon: <MessageSquare className="size-4" strokeWidth={1.7} />,
      show: perms.has("reviews:moderate"),
      badge: kpis && (kpis.pendingReviewsCount ?? 0) > 0 ? kpis.pendingReviewsCount : undefined,
      badgeTone: "warning",
    },
    {
      id: "reports",
      label: "Reports & Analytics",
      shortLabel: "Reports",
      group: "Insights & Content",
      icon: <BarChart3 className="size-4" strokeWidth={1.7} />,
      show: perms.has("reports:read"),
    },
    {
      id: "cms",
      label: "CMS Pages",
      shortLabel: "CMS",
      group: "Insights & Content",
      icon: <FileText className="size-4" strokeWidth={1.7} />,
      show: perms.has("cms:manage"),
    },
    {
      id: "notifications",
      label: "Notifications",
      shortLabel: "Alerts",
      group: "Platform",
      icon: <Bell className="size-4" strokeWidth={1.7} />,
      show: perms.has("settings:read"),
    },
    {
      id: "integrations",
      label: "API, Webhooks & Flags",
      shortLabel: "Integrations",
      group: "Platform",
      icon: <Plug className="size-4" strokeWidth={1.7} />,
      show: perms.has("integrations:manage"),
    },
    {
      id: "settings",
      label: "Store Settings",
      shortLabel: "Settings",
      group: "Platform",
      icon: <Settings className="size-4" strokeWidth={1.7} />,
      show: perms.has("settings:read"),
    },
    {
      id: "staff",
      label: "Staff & Audit",
      shortLabel: "Staff",
      group: "Platform",
      icon: <ShieldCheck className="size-4" strokeWidth={1.7} />,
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
  const canAccessTab = (target: OverviewTargetTab) => navItems.some((n) => n.id === target);

  // Split visible items into Corbel top pill tabs + "More" overflow menu
  const primaryTabs = PRIMARY_TAB_ORDER.map((id) => navItems.find((n) => n.id === id)).filter(
    (item): item is NavItemConfig => Boolean(item),
  );
  const primaryIdSet = new Set(primaryTabs.map((t) => t.id));
  const overflowItems = navItems.filter((n) => !primaryIdSet.has(n.id));
  const activeInMore = overflowItems.some((n) => n.id === tab);

  const topPillItems: CorbelPillTabItem<AdminTab | "more">[] = [
    ...primaryTabs.map((item) => ({
      id: item.id,
      label: item.shortLabel,
      count: item.id === "orders" ? openOrdersBadge : undefined,
    })),
    ...(overflowItems.length > 0
      ? [
          {
            id: "more" as const,
            label: activeInMore
              ? (overflowItems.find((n) => n.id === tab)?.shortLabel ?? "More")
              : "More",
            current: activeInMore,
            trail: (
              <ChevronDown
                size={14}
                strokeWidth={2.3}
                aria-hidden="true"
                className={`-ml-0.5 transition-transform ${moreMenuOpen ? "rotate-180" : ""}`}
              />
            ),
            attrs: {
              "aria-expanded": moreMenuOpen,
              "aria-haspopup": "menu" as const,
            },
          },
        ]
      : []),
  ];

  // Command palette actions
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
    ...CORBEL_PALETTES.map((p) => ({
      id: `pal-${p.id}`,
      label: `Palette: ${p.label}`,
      meta: "Appearance",
      icon: <Palette className="size-4" />,
      run: () => {
        setCorbelPalette(p.id);
        setPaletteOpen(false);
      },
    })),
    {
      id: "act-theme",
      label:
        theme === "daylight"
          ? "Switch to Dark Obsidian Studio"
          : "Switch to Daylight Gallery Studio",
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

  const allDockShortcuts: {
    id: AdminTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    show: boolean;
  }[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />,
      show: true,
    },
    {
      id: "orders",
      label: "Orders",
      icon: <ShoppingBag size={18} strokeWidth={1.75} aria-hidden="true" />,
      badge: openOrdersBadge > 0 ? openOrdersBadge : undefined,
      show: perms.has("orders:read"),
    },
    {
      id: "products",
      label: "Products",
      icon: <Package size={18} strokeWidth={1.75} aria-hidden="true" />,
      show: perms.has("products:read"),
    },
    {
      id: "inventory",
      label: "Inventory",
      icon: <Boxes size={18} strokeWidth={1.75} aria-hidden="true" />,
      badge: kpis && (kpis.lowStockCount ?? 0) > 0 ? kpis.lowStockCount : undefined,
      show: perms.has("inventory:read"),
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings size={18} strokeWidth={1.75} aria-hidden="true" />,
      show: perms.has("settings:read"),
    },
  ];
  const dockNavShortcuts = allDockShortcuts.filter((item) => item.show);

  return (
    <MotionConfig reducedMotion="user">
      <AdminThemeContext.Provider value={{ theme, setTheme }}>
        <div
          ref={rootRef}
          data-admin-surface=""
          data-admin-theme={theme}
          data-corbel-palette={corbelPalette}
          className="cb-admin relative isolate min-h-svh w-full min-w-0 overflow-x-clip transition-colors duration-200"
        >
          {/* Corbel Ambient Drifting Mesh Backdrop */}
          <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>

          <div className="relative mx-auto flex min-h-svh w-full max-w-[100rem] flex-col">
            {/* Corbel Floating Dock: Left dark vertical pill on lg+, bottom bar on mobile */}
            <aside
              aria-label="Workspace and tools"
              className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center"
            >
              <motion.nav
                aria-label="Admin dock"
                className="relative flex items-center gap-1 rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[0_20px_40px_-18px_rgba(10,20,30,.5)] lg:flex-col lg:p-2 [.cb-admin[data-admin-theme=obsidian]_&]:shadow-[inset_0_0_0_1px_var(--cb-line),0_20px_40px_-18px_rgba(0,0,0,.65)] [.cb-admin[data-admin-theme=obsidian]_&]:backdrop-blur-[18px]"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, ease: CB_EXPO }}
              >
                {dockNavShortcuts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={
                      item.badge ? `${item.label}, ${item.badge} pending` : item.label
                    }
                    aria-current={tab === item.id ? "page" : undefined}
                    onClick={() => setTab(item.id)}
                    className={`cb-dock-btn ${item.id === "products" || item.id === "inventory" || item.id === "settings" ? "max-lg:hidden" : ""}`}
                  >
                    {item.icon}
                    {item.badge !== undefined && (
                      <span className="absolute right-px top-0.5 h-[17px] min-w-[17px] rounded-full bg-[var(--cb-coral)] px-1 text-center text-[10px] font-bold leading-[17px] text-[#14202a]">
                        {item.badge}
                      </span>
                    )}
                    <span className="cb-tipr">{item.label}</span>
                  </button>
                ))}

                {/* Mobile "Open admin navigation" button opening the full 14-module sheet */}
                <button
                  type="button"
                  aria-label="Open admin navigation"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((o) => !o)}
                  className="cb-dock-btn lg:hidden"
                >
                  <MoreHorizontal size={18} aria-hidden="true" />
                </button>

                <span
                  className="mx-1 my-2 w-px bg-white/15 lg:mx-2.5 lg:my-1 lg:h-px lg:w-6"
                  aria-hidden="true"
                />

                {/* Quick Command Palette Trigger */}
                <button
                  type="button"
                  aria-label="Open command palette"
                  onClick={() => {
                    setPaletteQuery("");
                    setPaletteActiveIdx(0);
                    setPaletteOpen(true);
                  }}
                  className="cb-dock-btn max-lg:hidden"
                >
                  <Search size={17} aria-hidden="true" />
                  <span className="cb-tipr">Jump to… (⌘K)</span>
                </button>

                {/* Live Data Refresh */}
                <button
                  type="button"
                  aria-label="Refresh live store data"
                  disabled={refreshing}
                  onClick={() => void loadOverview()}
                  className="cb-dock-btn"
                >
                  <RefreshCw size={17} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
                  <span className="cb-tipr">Refresh live data</span>
                </button>

                {/* Animated Theme Toggle */}
                <button
                  type="button"
                  aria-label={
                    theme === "daylight"
                      ? "Switch to Dark Obsidian theme"
                      : "Switch to Daylight Gallery theme"
                  }
                  onClick={(e) => toggleThemeAnimated(e.currentTarget)}
                  className="cb-dock-btn"
                >
                  <motion.span
                    key={theme}
                    initial={{ opacity: 0, scale: 0.78 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.35, ease: CB_BACK }}
                    className="inline-flex"
                  >
                    {theme === "daylight" ? (
                      <Moon size={17} aria-hidden="true" />
                    ) : (
                      <Sun size={17} aria-hidden="true" />
                    )}
                  </motion.span>
                  <span className="cb-tipr">
                    {theme === "daylight" ? "Obsidian dark" : "Daylight light"}
                  </span>
                </button>

                {/* Sign out */}
                <button
                  type="button"
                  aria-label="Sign out of Admin"
                  onClick={handleLogout}
                  className="cb-dock-btn max-lg:hidden"
                >
                  <LogOut size={17} aria-hidden="true" />
                  <span className="cb-tipr">Sign out</span>
                </button>
              </motion.nav>
            </aside>

            {/* Corbel Floating Top Header Bar */}
            <motion.header
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-5 lg:pl-[96px] lg:pr-8 lg:pt-5"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: CB_EXPO }}
            >
              {/* Brand Monolith */}
              <button
                type="button"
                onClick={() => setTab("overview")}
                className="inline-flex min-w-0 items-center gap-2.5 rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid h-10 w-10 flex-none place-items-center rounded-[13px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
                  <Drip4Mark className="size-5" />
                </span>
                <span className="grid min-w-0 leading-[1.2]">
                  <b className="truncate text-[16px] font-bold tracking-[-0.02em]">DRIP 4</b>
                  <small className="cb-muted whitespace-nowrap text-[11.5px] max-xl:hidden">
                    Sylhet Studio · Admin
                  </small>
                </span>
              </button>

              {/* Center Corbel Travelling Pill Tabs */}
              <div data-cb-more="" className="relative hidden min-w-0 justify-self-center lg:block">
                <CorbelPillTabs<AdminTab | "more">
                  label="Admin sections"
                  value={activeInMore ? "more" : tab}
                  items={topPillItems}
                  onSelect={(next) => {
                    if (next === "more") {
                      setMoreMenuOpen((o) => !o);
                      return;
                    }
                    setMoreMenuOpen(false);
                    setTab(next);
                  }}
                />

                <AnimatePresence>
                  {moreMenuOpen && overflowItems.length > 0 && (
                    <motion.div
                      role="menu"
                      aria-label="More admin modules"
                      className="cb-float absolute right-0 top-[calc(100%+10px)] z-50 w-[256px] rounded-[20px] p-1.5"
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.14 } }}
                      transition={{ duration: 0.25, ease: CB_BACK }}
                    >
                      <ul className="m-0 grid list-none gap-0.5 p-0">
                        {overflowItems.map((item) => {
                          const on = tab === item.id;
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                role="menuitem"
                                aria-current={on ? "page" : undefined}
                                onClick={() => {
                                  setTab(item.id);
                                  setMoreMenuOpen(false);
                                }}
                                className={`flex h-10 w-full items-center gap-2.5 rounded-[13px] px-3 text-left text-[13px] font-semibold transition-colors ${
                                  on
                                    ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                                    : "hover:bg-[var(--cb-well)]"
                                }`}
                              >
                                <span className={on ? "" : "cb-muted"}>{item.icon}</span>
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                {item.badge !== undefined && (
                                  <span className="cb-well rounded-full px-1.5 py-0.5 text-[10px] font-bold">
                                    {item.badge}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Right Utility Cluster: Palette Picker + Store Link + Operator Avatar */}
              <div className="flex items-center gap-2 justify-self-end">
                {/* 4-Palette Switcher (Mono / Pastel / Ocean / Sage) */}
                <div data-cb-pal="" className="relative">
                  <button
                    type="button"
                    aria-label="Switch dashboard palette"
                    aria-expanded={paletteMenuOpen}
                    onClick={() => setPaletteMenuOpen((o) => !o)}
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--cb-glass-2)] px-3 text-xs font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)] transition-colors hover:bg-[var(--cb-glass-3)]"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-4 grid-cols-2 overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,.15)]"
                    >
                      {(CORBEL_PALETTES.find((p) => p.id === corbelPalette)?.sw ?? []).map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))}
                    </span>
                    <span className="hidden capitalize sm:inline">{corbelPalette}</span>
                  </button>

                  <AnimatePresence>
                    {paletteMenuOpen && (
                      <motion.div
                        role="dialog"
                        aria-label="Choose dashboard colour palette"
                        className="cb-float absolute right-0 top-[calc(100%+10px)] z-50 w-[216px] rounded-[20px] p-2"
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.14 } }}
                        transition={{ duration: 0.25, ease: CB_BACK }}
                      >
                        <p className="cb-faint px-2.5 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                          Dashboard palette
                        </p>
                        <div className="grid gap-1">
                          {CORBEL_PALETTES.map((p) => {
                            const on = corbelPalette === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  setCorbelPalette(p.id);
                                  setPaletteMenuOpen(false);
                                }}
                                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-xs font-semibold transition-colors ${
                                  on
                                    ? "bg-[var(--cb-well)] text-[var(--cb-text)]"
                                    : "cb-muted hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="grid size-5 grid-cols-2 overflow-hidden rounded-md shadow-[inset_0_0_0_1px_rgba(0,0,0,.1)]"
                                >
                                  {p.sw.map((c) => (
                                    <i key={c} style={{ background: c }} />
                                  ))}
                                </span>
                                <span className="flex-1">{p.label}</span>
                                {on && <Check className="size-3.5" strokeWidth={2.5} />}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <Link
                  href="/"
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--cb-glass-2)] px-3.5 text-xs font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)] transition-colors hover:bg-[var(--cb-glass-3)]"
                >
                  <span>Store</span>
                  <ArrowUpRight className="size-3.5" />
                </Link>

                <span
                  title={`${me.user.fullName} (${me.user.role.replace(/_/g, " ")})`}
                  className="grid h-10 w-10 place-items-center rounded-full bg-[var(--cb-glass-2)] p-0.5 shadow-[inset_0_0_0_1px_var(--cb-rim)]"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-[var(--cb-pill)] text-[11px] font-bold text-[var(--cb-on-pill)]">
                    {initialsFor(me.user.fullName)}
                  </span>
                </span>
              </div>
            </motion.header>

            {/* Primary Workspace Content */}
            <main className="min-w-0 flex-1 px-4 pb-[112px] sm:px-6 lg:pb-12 lg:pl-[96px] lg:pr-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }}
                  transition={{ duration: 0.35, ease: CB_EXPO }}
                >
                  {tab === "overview" && (
                    <div className="space-y-4">
                      {/* Corbel Overview Hero Row: RiseTitle + Live Sync Pill + Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <CorbelRiseTitle text="Store Overview" />
                          <span className="inline-flex h-8 items-center gap-2 rounded-full bg-[var(--cb-glass-2)] px-3 text-xs font-semibold shadow-[inset_0_0_0_1px_var(--cb-line)]">
                            <span
                              className="cb-ping relative size-2 rounded-full bg-[var(--cb-up)]"
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">
                              BDT ৳{syncedTimeLabel ? ` · ${syncedTimeLabel}` : ""}
                            </span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {perms.has("products:read") && (
                            <button
                              type="button"
                              onClick={() =>
                                triggerCsvDownload("/api/admin/products/csv", "drip4-products.csv")
                              }
                              className="cb-btn"
                            >
                              <Download className="size-3.5" />
                              <span>Export CSV</span>
                            </button>
                          )}
                          {perms.has("products:write") && (
                            <button
                              type="button"
                              onClick={() => setTab("products")}
                              className="cb-btn cb-btn-ink"
                            >
                              <Package className="size-3.5" />
                              <span>Manage Catalog</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <AdminOverviewPanel
                        overview={overview}
                        loading={overviewLoading}
                        onNavigate={(nextTab) => setTab(nextTab)}
                        canAccess={canAccessTab}
                      />
                    </div>
                  )}

                  {tab === "products" && (
                    <AdminProductsPanel canWrite={perms.has("products:write")} />
                  )}
                  {tab === "inventory" && (
                    <AdminInventoryPanel canWrite={perms.has("inventory:write")} />
                  )}
                  {tab === "orders" && (
                    <AdminOrdersPanel
                      canWrite={perms.has("orders:write")}
                      canRefund={perms.has("orders:refund")}
                    />
                  )}
                  {tab === "returns" && (
                    <AdminReturnsPanel canRefund={perms.has("orders:refund")} />
                  )}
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
                          title={
                            customers.length === 0
                              ? "No customers recorded yet"
                              : "No matching customers"
                          }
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
                                  <td className="px-4 py-3 font-medium tabular-nums">
                                    {c.orderCount}
                                  </td>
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

                  {tab === "settings" && (
                    <AdminSettingsPanel canWrite={perms.has("settings:write")} />
                  )}
                  {tab === "staff" && (
                    <AdminStaffAuditPanel
                      canManageStaff={perms.has("staff:manage")}
                      canReadAudit={perms.has("audit:read")}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          {/* Mobile Corbel Floating Navigation Sheet Portal */}
          {mobileNavOpen &&
            createPortal(
              <div
                data-admin-surface=""
                data-admin-theme={theme}
                data-corbel-palette={corbelPalette}
                className="cb-admin fixed inset-0 z-50 lg:hidden"
              >
                <div
                  aria-hidden="true"
                  onClick={() => setMobileNavOpen(false)}
                  className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Admin navigation"
                  className="cb-float fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+66px)] z-10 mx-auto max-h-[78dvh] max-w-[390px] overflow-y-auto rounded-[24px] p-3 text-[var(--cb-text)]"
                >
                  <div className="flex items-center justify-between px-2 pb-2 pt-1">
                    <span className="text-sm font-bold">DRIP 4 Studio</span>
                    <button
                      type="button"
                      aria-label="Close navigation"
                      onClick={() => setMobileNavOpen(false)}
                      className="cb-muted inline-flex size-8 items-center justify-center rounded-full hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    {navGroups.map((group) => {
                      const items = navItems.filter((n) => n.group === group);
                      if (items.length === 0) return null;
                      return (
                        <div key={group}>
                          <p className="cb-faint px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                            {group}
                          </p>
                          <div className="grid gap-0.5">
                            {items.map((item) => {
                              const active = tab === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  aria-current={active ? "page" : undefined}
                                  onClick={() => {
                                    setTab(item.id);
                                    setMobileNavOpen(false);
                                  }}
                                  className={`flex h-10 w-full items-center justify-between gap-2.5 rounded-[13px] px-3 text-left text-[13.5px] font-semibold transition-colors ${
                                    active
                                      ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                                      : "hover:bg-[var(--cb-well)]"
                                  }`}
                                >
                                  <span className="flex items-center gap-2.5">
                                    <span className={active ? "" : "cb-muted"}>{item.icon}</span>
                                    <span>{item.label}</span>
                                  </span>
                                  {item.badge !== undefined && (
                                    <span className="cb-well rounded-full px-1.5 py-0.5 text-[10px] font-bold">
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

                  <div className="mt-3 flex items-center justify-between border-t border-[var(--cb-line)] px-2 pt-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{me.user.fullName}</p>
                      <p className="cb-faint truncate text-[11px] capitalize">
                        {me.user.role.replace(/_/g, " ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="cb-btn h-8 px-3 text-xs"
                    >
                      <LogOut className="size-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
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
                data-corbel-palette={corbelPalette}
                role="dialog"
                aria-modal="true"
                aria-label="Admin command palette"
                className="cb-admin fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
              >
                <div
                  aria-hidden="true"
                  onClick={() => setPaletteOpen(false)}
                  className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
                />
                <div className="cb-float relative z-10 w-full max-w-lg overflow-hidden rounded-[22px] text-[var(--cb-text)]">
                  <div className="flex items-center gap-2.5 border-b border-[var(--cb-line)] px-4 py-3">
                    <Command className="cb-muted size-4 shrink-0" />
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
                      placeholder="Jump to module, switch palette, or run action…"
                      className="w-full bg-transparent text-sm text-[var(--cb-text)] placeholder:text-[var(--cb-faint)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setPaletteOpen(false)}
                      className="rounded-md border border-[var(--cb-line-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cb-muted)]"
                    >
                      ESC
                    </button>
                  </div>

                  <ul className="max-h-80 overflow-y-auto p-1.5">
                    {filteredPalette.length === 0 ? (
                      <li className="cb-muted px-3 py-8 text-center text-xs">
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
                              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                                highlighted ? "bg-[var(--cb-well)] font-semibold" : "cb-muted"
                              }`}
                            >
                              <span className="flex items-center gap-2.5 text-[var(--cb-text)]">
                                <span className="cb-muted">{entry.icon}</span>
                                {entry.label}
                              </span>
                              <span className="cb-faint text-[11px]">{entry.meta}</span>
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
    </MotionConfig>
  );
}
