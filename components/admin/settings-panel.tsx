"use client";

import * as React from "react";
import {
  AdminNotice,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSelectClass,
  adminSurfaceClass,
} from "@/components/admin/admin-ui";
import { LimitsSettingsCard } from "@/components/admin/limits-settings-card";

interface ShippingZoneDraft {
  id?: string;
  code: string;
  name: string;
  areasText: string;
  methodType: "flat_rate" | "local_pickup";
  rateBdt: string;
  freeThresholdBdt: string;
  estimatedDays: string;
  instructions: string;
  isActive: boolean;
}

interface PaymentMethodDraft {
  id: string;
  code: string;
  name: string;
  description: string;
  instructions: string;
  accountDetails: string;
  accountType: "" | "payment" | "send_money" | "bank";
  requiresReference: boolean;
  isEnabled: boolean;
  sandboxMode: boolean;
}

export function AdminSettingsPanel({ canWrite }: { canWrite: boolean }) {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [store, setStore] = React.useState<Record<string, string>>({});
  const [taxEnabled, setTaxEnabled] = React.useState(false);
  const [taxMode, setTaxMode] = React.useState<"inclusive" | "exclusive">("inclusive");
  const [taxPercent, setTaxPercent] = React.useState("0");
  const [taxApplyShipping, setTaxApplyShipping] = React.useState(false);
  const [taxLabel, setTaxLabel] = React.useState("VAT");
  const [zones, setZones] = React.useState<ShippingZoneDraft[]>([]);
  const [payments, setPayments] = React.useState<PaymentMethodDraft[]>([]);
  const [sslConfigured, setSslConfigured] = React.useState(false);
  const [shopperAddressKnown, setShopperAddressKnown] = React.useState(true);

  const applySettingsPayload = React.useCallback((data: Record<string, unknown>) => {
    setStore((data.store as Record<string, string>) ?? {});
    const tax = data.tax as
      | { enabled: boolean; mode: "inclusive" | "exclusive"; rateBps: number; applyToShipping: boolean; label: string }
      | undefined;
    if (tax) {
      setTaxEnabled(Boolean(tax.enabled));
      setTaxMode(tax.mode);
      setTaxPercent(String((tax.rateBps ?? 0) / 100));
      setTaxApplyShipping(Boolean(tax.applyToShipping));
      setTaxLabel(tax.label || "VAT");
    }
    const rawZones = (data.shippingZones ?? []) as {
      id: string;
      code: string;
      name: string;
      areas?: string[];
      methodType: "flat_rate" | "local_pickup";
      rateMinor: number;
      freeShippingThresholdMinor: number | null;
      estimatedDays: string;
      instructions?: string | null;
      isActive: boolean;
    }[];
    setZones(
      rawZones.map((z) => ({
        id: z.id,
        code: z.code,
        name: z.name,
        areasText: Array.isArray(z.areas) ? z.areas.join(", ") : "",
        methodType: z.methodType,
        rateBdt: String(z.rateMinor / 100),
        freeThresholdBdt:
          z.freeShippingThresholdMinor !== null
            ? String(z.freeShippingThresholdMinor / 100)
            : "",
        estimatedDays: z.estimatedDays,
        instructions: z.instructions ?? "",
        isActive: z.isActive,
      })),
    );
    const rawPayments = (data.paymentMethods ?? []) as {
      id: string;
      code: string;
      name: string;
      description: string;
      instructions: string | null;
      accountDetails: string | null;
      accountType?: "payment" | "send_money" | "bank" | null;
      requiresReference: boolean;
      isEnabled: boolean;
      sandboxMode: boolean;
    }[];
    setPayments(
      rawPayments.map((pm) => ({
        id: pm.id,
        code: pm.code,
        name: pm.name,
        description: pm.description,
        instructions: pm.instructions ?? "",
        accountDetails: pm.accountDetails ?? "",
        accountType: pm.accountType ?? "",
        requiresReference: pm.requiresReference,
        isEnabled: pm.isEnabled,
        sandboxMode: pm.sandboxMode,
      })),
    );
    const envStatus = data.providerEnvStatus as { sslcommerzConfigured?: boolean } | undefined;
    setSslConfigured(Boolean(envStatus?.sslcommerzConfigured));
    setShopperAddressKnown(Boolean(data.shopperAddressKnown));
  }, []);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/admin/settings", { cache: "no-store" });
    if (res.ok) applySettingsPayload(await res.json());
  }, [applySettingsPayload]);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) applySettingsPayload(data);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applySettingsPayload]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store,
          tax: {
            enabled: taxEnabled,
            mode: taxMode,
            rateBps: Math.round(Number(taxPercent || 0) * 100),
            applyToShipping: taxApplyShipping,
            label: taxLabel.trim() || "VAT",
          },
          shippingZones: zones.map((z, idx) => ({
            id: z.id,
            code: z.code,
            name: z.name,
            areas: z.areasText
              .split(",")
              .map((a) => a.trim())
              .filter(Boolean),
            methodType: z.methodType,
            rateMinor: Math.round(Number(z.rateBdt || 0) * 100),
            freeShippingThresholdMinor: z.freeThresholdBdt.trim()
              ? Math.round(Number(z.freeThresholdBdt) * 100)
              : null,
            estimatedDays: z.estimatedDays,
            instructions: z.instructions.trim() || null,
            isActive: z.isActive,
            sortOrder: idx + 1,
          })),
          paymentMethods: payments.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            instructions: p.instructions || null,
            accountDetails: p.accountDetails || null,
            accountType: p.accountType || null,
            requiresReference: p.requiresReference,
            isEnabled: p.isEnabled,
            sandboxMode: p.sandboxMode,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Could not save settings.");
        return;
      }
      setNotice("All store, shipping, tax, and payment settings saved live.");
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <AdminSkeletonTable rows={6} />;
  }

  return (
    <form onSubmit={handleSave} className="space-y-7">
      <AdminPageHeader
        title="Store, Shipping, Tax & Payments"
        description="Operate storefront identity, Bangladesh delivery zones, VAT calculation, and checkout payment instructions without touching code."
        actions={
          canWrite && (
            <button type="submit" disabled={saving} className={adminBtnPrimary}>
              {saving ? "Saving…" : "Save all settings"}
            </button>
          )
        }
      />

      {notice && <AdminNotice>{notice}</AdminNotice>}

      {/* Storefront & CMS Copy */}
      <section className={`${adminSurfaceClass} space-y-4 p-6`}>
        <h2 className="text-sm font-semibold">Storefront Identity & Hero Copy</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Store Name
            <input
              disabled={!canWrite}
              value={store.store_name ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, store_name: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Support Email
            <input
              disabled={!canWrite}
              value={store.contact_email ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, contact_email: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Rail Hero Heading
            <input
              disabled={!canWrite}
              value={store.store_tagline ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, store_tagline: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Rail Hero Caption
            <input
              disabled={!canWrite}
              value={store.hero_caption ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, hero_caption: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Top Announcement Bar (leave blank to hide)
            <input
              disabled={!canWrite}
              value={store.announcement_bar ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, announcement_bar: e.target.value }))}
              placeholder="e.g. Free Dhaka delivery on orders over ৳3,000"
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Storefront Theme Preset
            <select
              disabled={!canWrite}
              value={store.theme_preset ?? "gallery"}
              onChange={(e) => setStore((s) => ({ ...s, theme_preset: e.target.value }))}
              className={`${adminSelectClass} h-10 text-sm`}
            >
              <option value="gallery">Gallery White (DRIP 4 Default)</option>
              <option value="warm">Warm Paper Editorial</option>
              <option value="obsidian">Obsidian Dark Gallery</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Return Window (Days)
            <input
              disabled={!canWrite}
              type="number"
              min="1"
              max="60"
              value={store.return_window_days ?? "7"}
              onChange={(e) => setStore((s) => ({ ...s, return_window_days: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Checkout Stock Reservation TTL (Minutes)
            <input
              disabled={!canWrite}
              type="number"
              min="5"
              max="60"
              value={store.reservation_ttl_minutes ?? "15"}
              onChange={(e) =>
                setStore((s) => ({ ...s, reservation_ttl_minutes: e.target.value }))
              }
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Loyalty: BDT Spend per 1 Point Earned
            <input
              disabled={!canWrite}
              type="number"
              min="10"
              value={store.loyalty_earn_bdt_per_point ?? "100"}
              onChange={(e) =>
                setStore((s) => ({ ...s, loyalty_earn_bdt_per_point: e.target.value }))
              }
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Unpaid Online Order Auto-Cancel (Minutes)
            <input
              disabled={!canWrite}
              type="number"
              min="5"
              max="1440"
              value={store.unpaid_order_expiry_minutes ?? "30"}
              onChange={(e) =>
                setStore((s) => ({ ...s, unpaid_order_expiry_minutes: e.target.value }))
              }
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Support Phone (shown to blocked / help shoppers)
            <input
              disabled={!canWrite}
              value={store.support_phone ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, support_phone: e.target.value }))}
              placeholder="e.g. 017XXXXXXXX"
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            WhatsApp Number (optional)
            <input
              disabled={!canWrite}
              value={store.whatsapp_number ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, whatsapp_number: e.target.value }))}
              placeholder="e.g. 88017XXXXXXXX"
              className={`${adminInputClass} h-10 text-sm`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            COD Confirmation Mode
            <select
              disabled={!canWrite}
              value={store.cod_confirmation_mode ?? "all"}
              onChange={(e) => setStore((s) => ({ ...s, cod_confirmation_mode: e.target.value }))}
              className={`${adminSelectClass} h-10 text-sm`}
            >
              <option value="all">Require confirmation on all COD orders</option>
              <option value="first_only">First-time phone numbers only</option>
              <option value="above_amount">Orders above threshold amount</option>
              <option value="off">Off (confirm automatically)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Max Open COD Orders per Phone
            <input
              disabled={!canWrite}
              type="number"
              min="1"
              max="20"
              value={store.cod_max_open_orders ?? "3"}
              onChange={(e) => setStore((s) => ({ ...s, cod_max_open_orders: e.target.value }))}
              className={`${adminInputClass} h-10 text-sm tabular-nums`}
            />
          </label>
        </div>
      </section>

      {/* Shipping Zones */}
      <section className={`${adminSurfaceClass} space-y-4 p-6`}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Shipping Zones & Delivery Rates</h2>
          {canWrite && (
            <button
              type="button"
              onClick={() =>
                setZones((prev) => [
                  ...prev,
                  {
                    code: `zone_${Date.now().toString(36)}`,
                    name: "Express Delivery",
                    areasText: "Dhaka",
                    methodType: "flat_rate",
                    rateBdt: "120",
                    freeThresholdBdt: "",
                    estimatedDays: "Same day",
                    instructions: "",
                    isActive: true,
                  },
                ])
              }
              className={`${adminBtnSecondary} h-8 px-3`}
            >
              + Add zone
            </button>
          )}
        </div>

        <div className="space-y-3">
          {zones.map((z, idx) => (
            <div
              key={z.id ?? z.code}
              className="grid gap-3 rounded-lg border border-border/80 bg-[var(--admin-surface-subtle)]/60 p-4 sm:grid-cols-6"
            >
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground sm:col-span-2">
                Zone Name
                <input
                  disabled={!canWrite}
                  value={z.name}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                    )
                  }
                  className={adminInputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                Rate (৳)
                <input
                  disabled={!canWrite || z.methodType === "local_pickup"}
                  type="number"
                  min="0"
                  value={z.rateBdt}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, rateBdt: e.target.value } : row)),
                    )
                  }
                  className={`${adminInputClass} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                Free over (৳)
                <input
                  disabled={!canWrite || z.methodType === "local_pickup"}
                  type="number"
                  min="0"
                  value={z.freeThresholdBdt}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, freeThresholdBdt: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder="None"
                  className={`${adminInputClass} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                Est. Window
                <input
                  disabled={!canWrite}
                  value={z.estimatedDays}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, estimatedDays: e.target.value } : row,
                      ),
                    )
                  }
                  className={adminInputClass}
                />
              </label>
              <label className="flex items-center gap-2 pt-4 text-xs text-foreground">
                <input
                  disabled={!canWrite}
                  type="checkbox"
                  checked={z.isActive}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, isActive: e.target.checked } : row,
                      ),
                    )
                  }
                  className="accent-foreground"
                />
                Enabled
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground sm:col-span-3">
                Delivery Areas (comma-separated)
                <input
                  disabled={!canWrite}
                  value={z.areasText}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, areasText: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Dhaka, Dhanmondi, Gulshan, Banani…"
                  className={adminInputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-muted-foreground sm:col-span-3">
                Delivery Instructions
                <input
                  disabled={!canWrite}
                  value={z.instructions}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, instructions: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Shown to shoppers when selecting this zone"
                  className={adminInputClass}
                />
              </label>
            </div>
          ))}
        </div>
      </section>

      {/* Tax / VAT Settings */}
      <section className={`${adminSurfaceClass} space-y-4 p-6`}>
        <h2 className="text-sm font-semibold">Tax / VAT Configuration</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              disabled={!canWrite}
              type="checkbox"
              checked={taxEnabled}
              onChange={(e) => setTaxEnabled(e.target.checked)}
              className="accent-foreground"
            />
            Enable tax calculation
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Mode
            <select
              disabled={!canWrite}
              value={taxMode}
              onChange={(e) => setTaxMode(e.target.value as "inclusive" | "exclusive")}
              className={adminSelectClass}
            >
              <option value="inclusive">Tax-inclusive (included in price)</option>
              <option value="exclusive">Tax-exclusive (added at checkout)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Rate (%)
            <input
              disabled={!canWrite}
              type="number"
              step="0.5"
              min="0"
              max="50"
              value={taxPercent}
              onChange={(e) => setTaxPercent(e.target.value)}
              className={`${adminInputClass} tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Label
            <input
              disabled={!canWrite}
              value={taxLabel}
              onChange={(e) => setTaxLabel(e.target.value)}
              className={adminInputClass}
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            disabled={!canWrite}
            type="checkbox"
            checked={taxApplyShipping}
            onChange={(e) => setTaxApplyShipping(e.target.checked)}
            className="accent-foreground"
          />
          Apply tax to shipping charge as well
        </label>
      </section>

      {/* Payment Methods */}
      <section className={`${adminSurfaceClass} space-y-4 p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Payment Methods & Provider Adapters</h2>
          <AdminStatusPill
            label={sslConfigured ? "SSLCommerz Configured" : "SSLCommerz Unconfigured"}
            tone={sslConfigured ? "positive" : "neutral"}
          />
        </div>

        <div className="space-y-3">
          {payments.map((pm, idx) => (
            <div
              key={pm.id}
              className="space-y-3 rounded-lg border border-border/80 bg-[var(--admin-surface-subtle)]/60 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{pm.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{pm.code}</p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    disabled={!canWrite}
                    type="checkbox"
                    checked={pm.isEnabled}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, isEnabled: e.target.checked } : row,
                        ),
                      )
                    }
                    className="accent-foreground"
                  />
                  Enabled at checkout
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                  Account / Merchant Number
                  <input
                    disabled={!canWrite}
                    value={pm.accountDetails}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, accountDetails: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="e.g. 01712345678"
                    className={adminInputClass}
                  />
                </label>
                {(pm.code === "manual_bkash" ||
                  pm.code === "manual_nagad" ||
                  pm.code === "manual_bank") && (
                  <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                    Account Type
                    <select
                      disabled={!canWrite}
                      value={pm.accountType}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  accountType: e.target.value as PaymentMethodDraft["accountType"],
                                }
                              : row,
                          ),
                        )
                      }
                      className={adminSelectClass}
                    >
                      <option value="">Select type…</option>
                      <option value="payment">Payment (Merchant)</option>
                      <option value="send_money">Send Money (Personal)</option>
                      <option value="bank">Bank Transfer</option>
                    </select>
                  </label>
                )}
                <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                  Customer Instructions
                  <input
                    disabled={!canWrite}
                    value={pm.instructions}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, instructions: e.target.value } : row,
                        ),
                      )
                    }
                    className={adminInputClass}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      <LimitsSettingsCard
        store={store}
        onChange={(key, value) => setStore((s) => ({ ...s, [key]: value }))}
        canWrite={canWrite}
        shopperAddressKnown={shopperAddressKnown}
      />
    </form>
  );
}
