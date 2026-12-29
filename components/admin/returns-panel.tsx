"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import {
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSelectClass,
  adminSurfaceClass,
  adminTableWrapClass,
  adminTextareaClass,
  adminTheadClass,
} from "@/components/admin/admin-ui";
import { RETURN_STATUSES, type ReturnStatus } from "@/db/schema";
import { formatMoneyMinor } from "@/lib/domain/money";

interface AdminReturnRow {
  id: string;
  orderId: string;
  orderNumber: string;
  exchangeOrderNumber?: string | null;
  customerName: string;
  customerEmail: string;
  type: "return" | "exchange";
  status: ReturnStatus;
  reason: string;
  items?: { orderItemId: string; quantity: number; exchangeSize?: string }[];
  resolutionNote: string | null;
  refundAmountMinor: number;
  restockedAt?: string | null;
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
      <AdminPageHeader
        title="Returns & Exchanges"
        description="Review customer return or size-exchange requests, restore inventory, and record partial or full refunds."
        actions={
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className={adminSelectClass}
          >
            <option value="all">All requests</option>
            {RETURN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        }
      />

      {notice && <AdminNotice>{notice}</AdminNotice>}

      {loading ? (
        <AdminSkeletonTable rows={4} />
      ) : returns.length === 0 ? (
        <AdminEmptyState
          icon={<RotateCcw className="size-5" />}
          title="No return or exchange requests"
          description="Requests submitted by customers from their account portal will appear here for approval and restock."
        />
      ) : (
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Type / Reason</th>
                <th className="px-4 py-3">Refunded</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {returns.map((r) => (
                <tr key={r.id} className="hover:bg-muted/35">
                  <td className="px-4 py-3 font-mono font-medium">{r.orderNumber}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.customerName}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium capitalize">{r.type}:</span> {r.reason}
                    {r.exchangeOrderNumber && (
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        Replacement order: {r.exchangeOrderNumber}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatMoneyMinor(r.refundAmountMinor)}
                  </td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={r.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(r);
                        setStatus(r.status);
                        setResolutionNote(r.resolutionNote ?? "");
                        setRefundBdt("");
                      }}
                      className={`${adminBtnSecondary} h-7 px-3`}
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
        <form onSubmit={handleSave} className={`${adminSurfaceClass} space-y-4 p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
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
            {selected.restockedAt ? " · Already restocked" : ""}
          </p>
          {selected.items && selected.items.length > 0 && (
            <ul className="rounded-lg border border-border/70 bg-muted/30 p-3 text-xs">
              {selected.items.map((it, idx) => (
                <li key={`${it.orderItemId}-${idx}`}>
                  Item #{idx + 1}: qty {it.quantity}
                  {it.exchangeSize ? ` → replacement size ${it.exchangeSize}` : ""}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Next Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ReturnStatus)}
                className={adminSelectClass}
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
                  className={`${adminInputClass} tabular-nums`}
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
              Restore returned item stock (when received in good condition)
            </label>
          </div>
          <textarea
            rows={2}
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Resolution note sent to customer…"
            className={adminTextareaClass}
          />
          <button
            type="submit"
            disabled={saving}
            className={adminBtnPrimary}
          >
            {saving ? "Saving…" : "Update return request"}
          </button>
        </form>
      )}
    </div>
  );
}
