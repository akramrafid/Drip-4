"use client";

import * as React from "react";

interface ShippingZoneDraft {
  id?: string;
  code: string;
  name: string;
  methodType: "flat_rate" | "local_pickup";
  rateBdt: string;
  freeThresholdBdt: string;
  estimatedDays: string;
  isActive: boolean;
}

interface PaymentMethodDraft {
  id: string;
  code: string;
  name: string;
  description: string;
  instructions: string;
  accountDetails: string;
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
      methodType: "flat_rate" | "local_pickup";
      rateMinor: number;
      freeShippingThresholdMinor: number | null;
      estimatedDays: string;
      isActive: boolean;
    }[];
    setZones(
      rawZones.map((z) => ({
        id: z.id,
        code: z.code,
        name: z.name,
        methodType: z.methodType,
        rateBdt: String(z.rateMinor / 100),
        freeThresholdBdt:
          z.freeShippingThresholdMinor !== null
            ? String(z.freeShippingThresholdMinor / 100)
            : "",
        estimatedDays: z.estimatedDays,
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
        requiresReference: pm.requiresReference,
        isEnabled: pm.isEnabled,
        sandboxMode: pm.sandboxMode,
      })),
    );
    const envStatus = data.providerEnvStatus as { sslcommerzConfigured?: boolean } | undefined;
    setSslConfigured(Boolean(envStatus?.sslcommerzConfigured));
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
            methodType: z.methodType,
            rateMinor: Math.round(Number(z.rateBdt || 0) * 100),
            freeShippingThresholdMinor: z.freeThresholdBdt.trim()
              ? Math.round(Number(z.freeThresholdBdt) * 100)
              : null,
            estimatedDays: z.estimatedDays,
            isActive: z.isActive,
            sortOrder: idx + 1,
          })),
          paymentMethods: payments.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            instructions: p.instructions || null,
            accountDetails: p.accountDetails || null,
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
    return <p className="py-10 text-sm text-muted-foreground">Loading store settings…</p>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Store, Shipping, Tax & Payments</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Operate storefront text, Bangladesh delivery rates, VAT, and payment instructions
            without touching code.
          </p>
        </div>
        {canWrite && (
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-foreground px-6 py-2.5 text-xs font-medium text-background disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save all settings"}
          </button>
        )}
      </div>

      {notice && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">
          {notice}
        </p>
      )}

      {/* Storefront & CMS Copy */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <h2 className="text-base font-medium">Storefront Identity & Hero Copy</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Store Name
            <input
              disabled={!canWrite}
              value={store.store_name ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, store_name: e.target.value }))}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Support Email
            <input
              disabled={!canWrite}
              value={store.contact_email ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, contact_email: e.target.value }))}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Rail Hero Heading
            <input
              disabled={!canWrite}
              value={store.store_tagline ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, store_tagline: e.target.value }))}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Rail Hero Caption
            <input
              disabled={!canWrite}
              value={store.hero_caption ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, hero_caption: e.target.value }))}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground sm:col-span-2">
            Top Announcement Bar (leave blank to hide)
            <input
              disabled={!canWrite}
              value={store.announcement_bar ?? ""}
              onChange={(e) => setStore((s) => ({ ...s, announcement_bar: e.target.value }))}
              placeholder="e.g. Free Dhaka delivery on orders over ৳3,000"
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Storefront Theme Preset
            <select
              disabled={!canWrite}
              value={store.theme_preset ?? "gallery"}
              onChange={(e) => setStore((s) => ({ ...s, theme_preset: e.target.value }))}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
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
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums text-foreground"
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
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums text-foreground"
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
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums text-foreground"
            />
          </label>
        </div>
      </section>

      {/* Shipping Zones */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-medium">Shipping Zones & Delivery Rates</h2>
          {canWrite && (
            <button
              type="button"
              onClick={() =>
                setZones((prev) => [
                  ...prev,
                  {
                    code: `zone_${Date.now().toString(36)}`,
                    name: "Express Delivery",
                    methodType: "flat_rate",
                    rateBdt: "120",
                    freeThresholdBdt: "",
                    estimatedDays: "Same day",
                    isActive: true,
                  },
                ])
              }
              className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted"
            >
              + Add zone
            </button>
          )}
        </div>

        <div className="space-y-3">
          {zones.map((z, idx) => (
            <div
              key={z.id ?? z.code}
              className="grid gap-3 rounded-xl border border-border/80 p-4 sm:grid-cols-6"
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
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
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
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground"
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
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground"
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
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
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
            </div>
          ))}
        </div>
      </section>

      {/* Tax / VAT Settings */}
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <h2 className="text-base font-medium">Tax / VAT Configuration</h2>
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
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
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
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Label
            <input
              disabled={!canWrite}
              value={taxLabel}
              onChange={(e) => setTaxLabel(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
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
      <section className="space-y-4 rounded-2xl border border-border p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-medium">Payment Methods & Provider Adapters</h2>
          <span className="text-xs text-muted-foreground">
            SSLCommerz env credentials: {sslConfigured ? "Configured" : "Not configured yet"}
          </span>
        </div>

        <div className="space-y-3">
          {payments.map((pm, idx) => (
            <div key={pm.id} className="space-y-3 rounded-xl border border-border/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{pm.name}</p>
                  <p className="text-xs text-muted-foreground">Code: {pm.code}</p>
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
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                  Account / Merchant Number shown at checkout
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
                    placeholder="e.g. bKash Merchant: 017XX-XXXXXX"
                    className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>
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
                    className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
