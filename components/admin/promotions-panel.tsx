"use client";

import * as React from "react";
import { Gift, Plus, Tag, Trash2 } from "lucide-react";
import { formatMoneyMinor } from "@/lib/domain/money";

interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  type: "percentage" | "fixed_cart" | "free_shipping";
  value: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  firstPurchaseOnly: boolean;
  usageCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
}

interface GiftCardRow {
  id: string;
  code: string;
  initialBalanceMinor: number;
  currentBalanceMinor: number;
  recipientEmail: string | null;
  recipientName: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export function AdminPromotionsPanel() {
  const [coupons, setCoupons] = React.useState<CouponRow[]>([]);
  const [giftCards, setGiftCards] = React.useState<GiftCardRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Coupon form
  const [code, setCode] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<"percentage" | "fixed_cart" | "free_shipping">("percentage");
  const [valueInput, setValueInput] = React.useState("10");
  const [minOrderBdt, setMinOrderBdt] = React.useState("0");
  const [maxDiscountBdt, setMaxDiscountBdt] = React.useState("");
  const [usageLimit, setUsageLimit] = React.useState("");
  const [perCustomerLimit, setPerCustomerLimit] = React.useState("");
  const [firstPurchaseOnly, setFirstPurchaseOnly] = React.useState(false);
  const [expiresAt, setExpiresAt] = React.useState("");

  // Gift card form
  const [gcAmountBdt, setGcAmountBdt] = React.useState("1000");
  const [gcRecipientEmail, setGcRecipientEmail] = React.useState("");
  const [gcRecipientName, setGcRecipientName] = React.useState("");
  const [gcNote, setGcNote] = React.useState("");

  const load = React.useCallback(async () => {
    const [cRes, gRes] = await Promise.all([
      fetch("/api/admin/coupons", { cache: "no-store" }),
      fetch("/api/admin/gift-cards", { cache: "no-store" }),
    ]);
    if (cRes.ok) setCoupons((await cRes.json()).coupons ?? []);
    if (gRes.ok) setGiftCards((await gRes.json()).giftCards ?? []);
  }, []);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/coupons", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/gift-cards", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cData, gData]) => {
        if (!active) return;
        if (cData) setCoupons(cData.coupons ?? []);
        if (gData) setGiftCards(gData.giftCards ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const val =
      type === "free_shipping"
        ? 0
        : Math.round(Number(valueInput) * 100); // % -> bps, BDT -> paisa
    const res = await fetch("/api/admin/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        description: description.trim() || null,
        type,
        value: val,
        minOrderMinor: Math.round(Number(minOrderBdt || 0) * 100),
        maxDiscountMinor: maxDiscountBdt.trim() ? Math.round(Number(maxDiscountBdt) * 100) : null,
        usageLimit: usageLimit.trim() ? Number(usageLimit) : null,
        perCustomerLimit: perCustomerLimit.trim() ? Number(perCustomerLimit) : null,
        firstPurchaseOnly,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        isActive: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create coupon.");
      return;
    }
    setCode("");
    setDescription("");
    setNotice(`Created coupon ${data.coupon.code}.`);
    await load();
  };

  const handleToggleCoupon = async (c: CouponRow) => {
    await fetch(`/api/admin/coupons/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    await load();
  };

  const handleDeleteCoupon = async (id: string) => {
    if (!window.confirm("Delete this coupon?")) return;
    await fetch(`/api/admin/coupons/${id}`, { method: "DELETE" });
    await load();
  };

  const handleIssueGiftCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/gift-cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        initialBalanceMinor: Math.round(Number(gcAmountBdt) * 100),
        recipientEmail: gcRecipientEmail.trim() || null,
        recipientName: gcRecipientName.trim() || null,
        note: gcNote.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not issue gift card.");
      return;
    }
    setGcRecipientEmail("");
    setGcRecipientName("");
    setGcNote("");
    setNotice(`Issued gift card ${data.giftCard.code} (${formatMoneyMinor(data.giftCard.initialBalanceMinor)}).`);
    await load();
  };

  const handleToggleGiftCard = async (card: GiftCardRow) => {
    await fetch("/api/admin/gift-cards", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: card.id, isActive: !card.isActive }),
    });
    await load();
  };

  if (loading) return <p className="py-10 text-sm text-muted-foreground">Loading promotions…</p>;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">Coupons, Promotions & Gift Cards</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Deterministic stacking order: 1) Coupon → 2) Loyalty Points → 3) Gift Card tender.
        </p>
      </div>

      {notice && <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">{notice}</p>}
      {error && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          {error}
        </p>
      )}

      {/* Create Coupon */}
      <form onSubmit={handleCreateCoupon} className="space-y-4 rounded-2xl border border-border p-6">
        <h2 className="inline-flex items-center gap-2 text-base font-medium">
          <Tag className="size-4" /> Create Coupon Code
        </h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Code
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="DRIP10"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs uppercase text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Type
            <select
              value={type}
              onChange={(e) => setType(e.target.value as "percentage" | "fixed_cart" | "free_shipping")}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed_cart">Fixed Cart (BDT ৳)</option>
              <option value="free_shipping">Free Shipping</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {type === "percentage" ? "Percent (%)" : type === "fixed_cart" ? "Amount (৳)" : "Value"}
            <input
              disabled={type === "free_shipping"}
              type="number"
              min="0"
              step="0.5"
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Min Spend (৳)
            <input
              type="number"
              min="0"
              value={minOrderBdt}
              onChange={(e) => setMinOrderBdt(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Max Discount Cap (৳)
            <input
              type="number"
              min="0"
              value={maxDiscountBdt}
              onChange={(e) => setMaxDiscountBdt(e.target.value)}
              placeholder="Optional"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Total Usage Limit
            <input
              type="number"
              min="1"
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
              placeholder="Unlimited"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Per-Customer Limit
            <input
              type="number"
              min="1"
              value={perCustomerLimit}
              onChange={(e) => setPerCustomerLimit(e.target.value)}
              placeholder="Unlimited"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Expires At
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={firstPurchaseOnly}
              onChange={(e) => setFirstPurchaseOnly(e.target.checked)}
              className="accent-foreground"
            />
            First-time buyers only
          </label>
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-medium text-background"
          >
            <Plus className="size-3.5" /> Create coupon
          </button>
        </div>
      </form>

      {/* Coupons List */}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/35 uppercase tracking-[0.12em] text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Offer</th>
              <th className="px-4 py-3">Rules</th>
              <th className="px-4 py-3">Uses</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {coupons.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No coupons created yet.
                </td>
              </tr>
            ) : (
              coupons.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-foreground">{c.code}</td>
                  <td className="px-4 py-3">
                    {c.type === "percentage"
                      ? `${(c.value / 100).toFixed(1)}% off`
                      : c.type === "fixed_cart"
                        ? `${formatMoneyMinor(c.value)} off`
                        : "Free shipping"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    Min {formatMoneyMinor(c.minOrderMinor)}
                    {c.firstPurchaseOnly ? " · 1st order" : ""}
                    {c.perCustomerLimit ? ` · ${c.perCustomerLimit}/user` : ""}
                    {c.expiresAt ? ` · Exp ${c.expiresAt.slice(0, 10)}` : ""}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {c.usageCount}
                    {c.usageLimit ? ` / ${c.usageLimit}` : ""}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleCoupon(c)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                        c.isActive
                          ? "border-foreground text-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {c.isActive ? "Active" : "Paused"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCoupon(c.id)}
                      className="inline-flex size-7 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Gift Cards & Store Credit */}
      <section className="space-y-4">
        <form onSubmit={handleIssueGiftCard} className="space-y-4 rounded-2xl border border-border p-6">
          <h2 className="inline-flex items-center gap-2 text-base font-medium">
            <Gift className="size-4" /> Issue Gift Card / Store Credit
          </h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Amount (৳)
              <input
                required
                type="number"
                min="1"
                value={gcAmountBdt}
                onChange={(e) => setGcAmountBdt(e.target.value)}
                className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Recipient Name
              <input
                value={gcRecipientName}
                onChange={(e) => setGcRecipientName(e.target.value)}
                placeholder="Optional"
                className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Recipient Email
              <input
                type="email"
                value={gcRecipientEmail}
                onChange={(e) => setGcRecipientEmail(e.target.value)}
                placeholder="Optional"
                className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                className="h-9 w-full rounded-full bg-foreground px-4 text-xs font-medium text-background"
              >
                Issue Gift Card
              </button>
            </div>
          </div>
        </form>

        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/35 uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Initial</th>
                <th className="px-4 py-3">Remaining Balance</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {giftCards.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No gift cards issued yet.
                  </td>
                </tr>
              ) : (
                giftCards.map((gc) => (
                  <tr key={gc.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-foreground">{gc.code}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {gc.recipientName || gc.recipientEmail || "Bearer"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{formatMoneyMinor(gc.initialBalanceMinor)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">
                      {formatMoneyMinor(gc.currentBalanceMinor)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleGiftCard(gc)}
                        className="rounded-full border border-border px-2.5 py-0.5 text-[11px]"
                      >
                        {gc.isActive ? "Active" : "Disabled"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
