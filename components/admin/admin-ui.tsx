"use client";

import * as React from "react";

export type AdminTheme = "daylight" | "obsidian";

export const AdminThemeContext = React.createContext<{
  theme: AdminTheme;
  setTheme: (next: AdminTheme) => void;
}>({
  theme: "daylight",
  setTheme: () => {},
});

export function useAdminTheme() {
  return React.useContext(AdminThemeContext);
}

// Consistent Operate-mode control vocabulary across all 14 DRIP 4 admin panels
export const adminSurfaceClass =
  "rounded-[20px] border border-border bg-card shadow-[0_1px_0_rgba(255,255,255,0.55)_inset,0_18px_36px_-26px_rgba(0,0,0,0.18)]";

export const adminTableWrapClass =
  "overflow-x-auto rounded-[20px] border border-border bg-card shadow-[0_1px_0_rgba(255,255,255,0.55)_inset,0_18px_36px_-26px_rgba(0,0,0,0.18)]";

export const adminTheadClass =
  "border-b border-border bg-[var(--admin-surface-subtle)] text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground";

export const adminInputClass =
  "h-9 rounded-lg border border-input bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:opacity-55";

export const adminSelectClass =
  "h-9 rounded-lg border border-input bg-card px-3 text-xs text-foreground transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:opacity-55";

export const adminTextareaClass =
  "w-full rounded-lg border border-input bg-card p-3 text-xs text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:opacity-55";

export const adminBtnPrimary =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45";

export const adminBtnSecondary =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45";

export const adminBtnDanger =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] px-3 text-xs font-medium text-[var(--admin-danger)] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45";

export type StatusTone = "neutral" | "positive" | "warning" | "danger";

const EXACT_STATUS_TONES: Record<string, StatusTone> = {
  // Positive
  published: "positive",
  paid: "positive",
  completed: "positive",
  delivered: "positive",
  approved: "positive",
  active: "positive",
  enabled: "positive",
  sent: "positive",
  live: "positive",
  exchanged: "positive",
  // Warning
  pending: "warning",
  pending_payment: "warning",
  pending_verification: "warning",
  processing: "warning",
  on_hold: "warning",
  requested: "warning",
  received: "warning",
  packing: "warning",
  shipped: "warning",
  dispatched: "warning",
  draft: "warning",
  sandbox: "warning",
  logged_local: "warning",
  queued: "warning",
  partially_refunded: "warning",
  needs_checking: "warning",
  // Danger
  cancelled: "danger",
  canceled: "danger",
  failed: "danger",
  refunded: "danger",
  rejected: "danger",
  returned: "danger",
  suspended: "danger",
  revoked: "danger",
  critical: "danger",
  unpaid: "danger",
  // Neutral
  inactive: "neutral",
  disabled: "neutral",
  archived: "neutral",
  unfulfilled: "neutral",
};

export function statusToneFor(rawStatus: string): StatusTone {
  const key = rawStatus.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return EXACT_STATUS_TONES[key] ?? "neutral";
}

export function AdminStatusPill({
  label,
  tone,
}: {
  label: string;
  tone?: StatusTone;
}) {
  const resolved = tone ?? statusToneFor(label);
  const styles: Record<StatusTone, string> = {
    positive:
      "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)] border-[var(--admin-positive)]/20",
    warning:
      "bg-[var(--admin-warning-soft)] text-[var(--admin-warning)] border-[var(--admin-warning)]/20",
    danger:
      "bg-[var(--admin-danger-soft)] text-[var(--admin-danger)] border-[var(--admin-danger)]/20",
    neutral: "bg-muted text-muted-foreground border-border",
  };
  const dotStyles: Record<StatusTone, string> = {
    positive: "bg-[var(--admin-positive)]",
    warning: "bg-[var(--admin-warning)]",
    danger: "bg-[var(--admin-danger)]",
    neutral: "bg-muted-foreground/60",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize leading-tight whitespace-nowrap ${styles[resolved]}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dotStyles[resolved]}`} />
      <span>{label.replace(/_/g, " ")}</span>
    </span>
  );
}

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/80 pb-5">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 max-w-[68ch] text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function AdminNotice({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "danger";
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
        tone === "danger"
          ? "border-[var(--admin-danger)]/30 bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]"
          : "border-border bg-card text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.03)]"
      }`}
    >
      {children}
    </div>
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-[var(--admin-surface-subtle)] text-muted-foreground">
        {icon}
      </div>
      <h3 className="mt-3.5 text-sm font-medium tracking-tight text-foreground">{title}</h3>
      <p className="mt-1 max-w-[42ch] text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function AdminSkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className={`${adminTableWrapClass} p-4`}>
      <div className="space-y-3">
        <div className="h-7 w-full animate-pulse rounded-md bg-muted/80" />
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-1">
            <div className="h-9 w-9 shrink-0 animate-pulse rounded-lg bg-muted/70" />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted/60" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted/60" />
            <div className="h-4 w-20 animate-pulse rounded bg-muted/60" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function triggerCsvDownload(url: string, fallbackFilename: string) {
  fetch(url, { credentials: "same-origin" })
    .then(async (res) => {
      if (!res.ok) return;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = fallbackFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    })
    .catch(() => {});
}
