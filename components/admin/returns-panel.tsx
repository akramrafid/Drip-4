"use client";

import * as React from "react";
import { RETURN_STATUSES, type ReturnStatus } from "@/db/schema";
import { formatMoneyMinor } from "@/lib/domain/money";

interface AdminReturnRow {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  type: "return" | "exchange";
  status: ReturnStatus;
  reason: string;
  resolutionNote: string | null;
  refundAmountMinor: number;
  orderTotalMinor: number;
  orderRefundedMinor: number;
  createdAt: string;
}

export function AdminReturnsPanel({ canRefund }: { canRefund: boolean }) {
  const [returns, setReturns] = React.useState<AdminReturnRow[]>([]);
  const [filter, setFilter] = React.useState("all");
  const [loading, setLoading] = React.useState(true);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<AdminReturnRow | null>(null);
  const [status, setStatus] = React.useState<ReturnStatus>("approved");
  const [resolutionNote, setResolutionNote] = React.useState("");
  const [refundBdt, setRefundBdt] = React.useState("");
  const [restockItems, setRestockItems] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch(`/api/admin/returns?status=${encodeURIComponent(filter)}`, {
      cache: "no-store",
    });
    if (res.ok) setReturns((await res.json()).returns ?? []);
  }, [filter]);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/admin/returns?status=${encodeURIComponent(filter)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) setReturns(data.returns ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setNotice(null);
    try {
      const issueRefundMinor = refundBdt.trim() ? Math.round(Number(refundBdt) * 100) : 0;
      const res = await fetch(`/api/admin/returns/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          resolutionNote: resolutionNote.trim() || null,
          issueRefundMinor: canRefund ? issueRefundMinor : 0,
          restockItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Failed to update return.");
        return;
      }
      setNotice(`Return request for ${selected.orderNumber} updated to ${status}.`);
      setSelected(null);
      setRefundBdt("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Returns & Exchanges</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Review customer return/size-exchange requests, restore returned stock, and record
            partial or full refunds.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-9 rounded-full border border-border bg-background px-3 text-xs"
        >
          <option value="all">All requests</option>
          {RETURN_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">{notice}</p>
      )}

      {loading ? (
        <p className="py-10 text-sm text-muted-foreground">Loading return requests…</p>
      ) : returns.length === 0 ? (
        <div className="rounded-2xl border border-border p-12 text-center text-sm text-muted-foreground">
          No return or exchange requests yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/35 uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Type / Reason</th>
                <th className="px-4 py-3">Refunded</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {returns.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.orderNumber}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.customerName}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium capitalize">{r.type}:</span> {r.reason}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatMoneyMinor(r.refundAmountMinor)}
                  </td>
                  <td className="px-4 py-3 capitalize">{r.status}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(r);
                        setStatus(r.status);
                        setResolutionNote(r.resolutionNote ?? "");
                        setRefundBdt("");
                      }}
                      className="rounded-full border border-border px-3 py-1 text-[11px] font-medium hover:bg-muted"
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-border bg-muted/20 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium">
              Resolve {selected.type} — {selected.orderNumber}
            </h2>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Customer reason: <span className="text-foreground">{selected.reason}</span> · Remaining
            refundable:{" "}
            {formatMoneyMinor(Math.max(0, selected.orderTotalMinor - selected.orderRefundedMinor))}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Next Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ReturnStatus)}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
              >
                {RETURN_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {canRefund && (
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Issue Refund Now (৳, optional)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={refundBdt}
                  onChange={(e) => setRefundBdt(e.target.value)}
                  placeholder="0"
                  className="h-9 rounded-lg border border-border bg-background px-3 text-xs tabular-nums text-foreground"
                />
              </label>
            )}
            <label className="flex items-center gap-2 pt-4 text-xs text-foreground">
              <input
                type="checkbox"
                checked={restockItems}
                onChange={(e) => setRestockItems(e.target.checked)}
                className="accent-foreground"
              />
              Restore stock when refunding
            </label>
          </div>
          <textarea
            rows={2}
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Resolution note sent to customer…"
            className="w-full rounded-xl border border-border bg-background p-3 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-foreground px-5 py-2 text-xs font-medium text-background disabled:opacity-50"
          >
            {saving ? "Saving…" : "Update return request"}
          </button>
        </form>
      )}
    </div>
  );
}
