"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";

interface VariantRow {
  variantId: string;
  sku: string;
  size: string;
  stockQuantity: number;
  lowStockThreshold: number;
  productName: string;
  productImage: string | null;
}

interface MovementRow {
  id: string;
  sku: string;
  productName: string;
  size: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  note: string | null;
  createdAt: string;
}

interface ReservationRow {
  id: string;
  sku: string;
  productName: string;
  size: string;
  quantity: number;
  expiresAt: string;
}

export function AdminInventoryPanel({ canWrite }: { canWrite: boolean }) {
  const [variants, setVariants] = React.useState<VariantRow[]>([]);
  const [movements, setMovements] = React.useState<MovementRow[]>([]);
  const [reservations, setReservations] = React.useState<ReservationRow[]>([]);
  const [deltas, setDeltas] = React.useState<Record<string, string>>({});
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [lowOnly, setLowOnly] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/admin/inventory", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setVariants(data.variants ?? []);
      setMovements(data.movements ?? []);
      setReservations(data.reservations ?? []);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/inventory", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setVariants(data.variants ?? []);
        setMovements(data.movements ?? []);
        setReservations(data.reservations ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleAdjust = async (variantId: string) => {
    const rawDelta = Number(deltas[variantId] ?? "0");
    if (!Number.isInteger(rawDelta) || rawDelta === 0) {
      setFeedback("Enter a non-zero integer delta (e.g. +10 or -2).");
      return;
    }
    setBusyId(variantId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId,
          delta: rawDelta,
          note: notes[variantId] || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Adjustment failed.");
        return;
      }
      setDeltas((prev) => ({ ...prev, [variantId]: "" }));
      setNotes((prev) => ({ ...prev, [variantId]: "" }));
      setFeedback(
        `Updated ${data.adjustment.sku} -> new balance ${data.adjustment.balanceAfter}.`,
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const visibleVariants = lowOnly
    ? variants.filter((v) => v.stockQuantity <= v.lowStockThreshold)
    : variants;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Inventory & Stock Ledger</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Every adjustment runs inside a transaction and writes an auditable ledger entry.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border px-4 py-1.5 text-xs font-medium">
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => setLowOnly(e.target.checked)}
            className="accent-foreground"
          />
          Low stock alerts only
        </label>
      </div>

      {feedback && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">
          {feedback}
        </p>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/35 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Variant</th>
              <th className="px-4 py-3">SKU</th>
              <th className="px-4 py-3">Available</th>
              {canWrite && <th className="px-4 py-3">Adjust Stock</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {visibleVariants.map((v) => {
              const isLow = v.stockQuantity <= v.lowStockThreshold;
              return (
                <tr key={v.variantId}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{v.productName}</p>
                    <p className="text-xs text-muted-foreground">Size {v.size}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{v.sku}</td>
                  <td className="px-4 py-3 tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        isLow ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {isLow && <AlertTriangle className="size-3.5" />}
                      {v.stockQuantity}
                    </span>
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          value={deltas[v.variantId] ?? ""}
                          onChange={(e) =>
                            setDeltas((prev) => ({ ...prev, [v.variantId]: e.target.value }))
                          }
                          placeholder="+10 or -2"
                          className="h-8 w-24 rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums"
                        />
                        <input
                          value={notes[v.variantId] ?? ""}
                          onChange={(e) =>
                            setNotes((prev) => ({ ...prev, [v.variantId]: e.target.value }))
                          }
                          placeholder="Reason (restock, damaged…)"
                          className="h-8 w-44 rounded-lg border border-border bg-background px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === v.variantId}
                          onClick={() => void handleAdjust(v.variantId)}
                          className="h-8 rounded-full bg-foreground px-3.5 text-xs font-medium text-background disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Active Checkout Reservations */}
      {reservations.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-medium tracking-tight">
            Active Checkout Stock Holds ({reservations.length})
          </h2>
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/35 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Held Qty</th>
                  <th className="px-4 py-2.5">Expires At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {reservations.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono">{r.sku}</td>
                    <td className="px-4 py-2.5">
                      {r.productName} ({r.size})
                    </td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums">{r.quantity}</td>
                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                      {new Date(r.expiresAt).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Traceable Stock Movement Ledger */}
      <div className="space-y-3">
        <h2 className="text-base font-medium tracking-tight">Recent Stock Movements</h2>
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/35 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">SKU</th>
                <th className="px-4 py-2.5">Change</th>
                <th className="px-4 py-2.5">Balance</th>
                <th className="px-4 py-2.5">Reason / Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {movements.slice(0, 30).map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                    {new Date(m.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium">
                    {m.sku} ({m.size})
                  </td>
                  <td
                    className={`px-4 py-2.5 font-semibold tabular-nums ${
                      m.delta > 0 ? "text-foreground" : "text-destructive"
                    }`}
                  >
                    {m.delta > 0 ? `+${m.delta}` : m.delta}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{m.balanceAfter}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    <span className="capitalize">{m.reason.replace(/_/g, " ")}</span>
                    {m.note ? ` · ${m.note}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
