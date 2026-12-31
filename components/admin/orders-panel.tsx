"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Ban, CheckCircle2, Printer, ShieldCheck, ShoppingBag, Truck, X } from "lucide-react";
import {
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnDanger,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSelectClass,
  adminTableWrapClass,
  adminTheadClass,
  useAdminTheme,
} from "@/components/admin/admin-ui";
import {
  FULFILLMENT_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from "@/db/schema";
import { formatMoneyMinor } from "@/lib/domain/money";

interface OrderListItem {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethodName: string;
  paymentReference: string | null;
  totalMinor: number;
  itemCount: number;
  createdAt: string;
}

interface OrderList {
  /** The filters that these orders match. */
  filters: string;
  orders: OrderListItem[];
  hasMore: boolean;
}

interface OrderDetail extends Omit<OrderListItem, "itemCount"> {
  customerEmail: string;
  paymentMethodCode?: string;
  paymentSenderLast4?: string | null;
  needsRefundReview?: boolean;
  codConfirmedAt?: string | null;
  shippingMethodName: string;
  subtotalMinor: number;
  discountMinor: number;
  loyaltyDiscountMinor?: number;
  giftCardMinor?: number;
  giftCardRefundedMinor?: number;
  refundedMinor?: number;
  shippingMinor: number;
  taxMinor: number;
  customerNote: string | null;
  restockedAt: string | null;
  refunds?: {
    id: string;
    amountMinor: number;
    reason: string;
    restocked: boolean;
    createdAt: string;
  }[];
  shippingAddress: {
    recipientName: string;
    phone: string;
    division: string;
    district: string;
    area: string;
    streetAddress: string;
  } | null;
  items: {
    id: string;
    productNameSnapshot: string;
    skuSnapshot: string;
    sizeSnapshot: string;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
  }[];
  shipments: {
    id: string;
    courierName: string;
    trackingNumber: string;
    dispatchedAt: string | null;
  }[];
  events: {
    id: string;
    type: string;
    message: string;
    visibleToCustomer: boolean;
    createdAt: string;
  }[];
}

interface PhoneHistorySummary {
  phone: string;
  total: number;
  delivered: number;
  cancelled: number;
  refused: number;
  openCod: number;
  blocked: boolean;
  blockReason: string | null;
}

/** One page of orders, newest first, all older than `before`. Null when it did not load. */
async function fetchPage(filters: string, before?: string): Promise<OrderList | null> {
  const params = new URLSearchParams(filters);
  if (before) params.set("before", before);
  try {
    const res = await fetch(`/api/admin/orders?${params}`, { cache: "no-store" });
    return res.ok ? { filters, ...(await res.json()) } : null;
  } catch {
    return null;
  }
}

/** The list from the newest order on, until `atLeast()` orders are there or none are left. */
async function fetchOrders(filters: string, atLeast: () => number): Promise<OrderList | null> {
  let list = await fetchPage(filters);
  while (list?.hasMore && list.orders.length < atLeast()) {
    const next = await fetchPage(filters, list.orders.at(-1)?.id);
    list = next && { ...next, orders: [...list.orders, ...next.orders] };
  }
  return list;
}

export function AdminOrdersPanel({
  canWrite,
  canRefund,
}: {
  canWrite: boolean;
  canRefund: boolean;
}) {
  const { theme } = useAdminTheme();
  const [list, setList] = React.useState<OrderList | null>(null);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [queueFilter, setQueueFilter] = React.useState<
    "all" | "payments_to_check" | "cod_waiting" | "refund_needed"
  >("all");
  const [query, setQuery] = React.useState("");
  const [reloads, setReloads] = React.useState(0);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [selected, setSelected] = React.useState<OrderDetail | null>(null);
  const [phoneHistory, setPhoneHistory] = React.useState<PhoneHistorySummary | null>(null);
  const [blockReason, setBlockReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [nextStatus, setNextStatus] = React.useState("");
  const [nextPayment, setNextPayment] = React.useState("");
  const [nextFulfillment, setNextFulfillment] = React.useState("");
  const [note, setNote] = React.useState("");
  const [noteCustomerVisible, setNoteCustomerVisible] = React.useState(false);
  const [courierName, setCourierName] = React.useState("");
  const [trackingNumber, setTrackingNumber] = React.useState("");

  // Phase 2/3 Refund & Courier Adapter state
  const [refundAmountBdt, setRefundAmountBdt] = React.useState("");
  const [refundReason, setRefundReason] = React.useState("");
  const [refundRestockAll, setRefundRestockAll] = React.useState(false);
  const [courierProvider, setCourierProvider] = React.useState<"steadfast" | "pathao" | "redx" | "manual">("steadfast");
  const [courierMode, setCourierMode] = React.useState<"auto" | "sandbox" | "live">("auto");

  const params = new URLSearchParams();
  if (statusFilter !== "all") params.set("status", statusFilter);
  if (queueFilter !== "all") params.set("queue", queueFilter);
  if (query.trim()) params.set("q", query.trim());
  const filters = params.toString();
  const typingPause = params.has("q") ? 160 : 0;

  // What is on the screen now, for an answer that comes late.
  const onScreen = React.useRef({ filters, list });
  React.useEffect(() => {
    onScreen.current = { filters, list };
  }, [filters, list]);

  // Other filters start with the newest orders. A reload reads as many orders as are on the screen by then.
  React.useEffect(() => {
    let active = true;
    const rowsOnScreen = () => {
      const now = onScreen.current.list;
      return now?.filters === filters ? now.orders.length : 0;
    };
    const timer = window.setTimeout(async () => {
      const fresh = await fetchOrders(filters, rowsOnScreen);
      if (!active) return;
      if (fresh) setList(fresh);
      setFailed(!fresh);
    }, typingPause);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters, typingPause, reloads]);

  const loadOrders = () => {
    setFailed(false);
    setReloads((count) => count + 1);
  };

  const cannotLoadMore = loadingMore || list?.filters !== filters;
  const loadMore = async () => {
    if (!list || cannotLoadMore) return;
    setFailed(false);
    setLoadingMore(true);
    const next = await fetchPage(filters, list.orders.at(-1)?.id);
    setLoadingMore(false);
    if (onScreen.current.filters !== filters) return;
    if (!next) return setFailed(true);
    // After a reload these orders may no longer fit under the list.
    setList((now) =>
      now === list ? { ...next, orders: [...list.orders, ...next.orders] } : now,
    );
  };

  const openOrder = async (id: string) => {
    setNotice(null);
    const res = await fetch(`/api/admin/orders/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const o = data.order as OrderDetail;
      setSelected(o);
      setPhoneHistory((data.phoneHistory as PhoneHistorySummary) ?? null);
      setBlockReason("");
      setNextStatus(o.status);
      setNextPayment(o.paymentStatus);
      setNextFulfillment(o.fulfillmentStatus);
      setNote("");
      setCourierName("");
      setTrackingNumber("");
    }
  };

  const handleUpdateOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        paymentStatus: nextPayment,
        fulfillmentStatus: nextFulfillment,
      };
      if (note.trim()) {
        payload.note = note.trim();
        payload.noteVisibleToCustomer = noteCustomerVisible;
      }
      if (courierName.trim() && trackingNumber.trim()) {
        payload.shipment = {
          courierName: courierName.trim(),
          trackingNumber: trackingNumber.trim(),
        };
      }
      const res = await fetch(`/api/admin/orders/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Update failed.");
        return;
      }
      setSelected(data.order);
      setNextStatus(data.order.status);
      setNextPayment(data.order.paymentStatus);
      setNextFulfillment(data.order.fulfillmentStatus);
      setNote("");
      setCourierName("");
      setTrackingNumber("");
      setNotice("Order updated and audit logged.");
      loadOrders();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Orders & Fulfillment"
        description="Verify manual bKash/Nagad references, dispatch Bangladesh couriers, print invoices, or cancel with automatic stock restore."
        actions={
          <>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order #, phone, TrxID…"
              className={`${adminInputClass} w-52`}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={adminSelectClass}
            >
              <option value="all">All statuses</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </>
        }
      />

      {/* Queue quick filters (Tasks 3.4, 3.5, 3.7) */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All orders"],
            ["payments_to_check", "Payments to check"],
            ["cod_waiting", "COD waiting confirmation"],
            ["refund_needed", "Refund needed"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setQueueFilter(key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              queueFilter === key
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!list || (list.orders.length === 0 && list.filters !== filters) ? (
        !failed && <AdminSkeletonTable rows={5} />
      ) : list.orders.length === 0 ? (
        <AdminEmptyState
          icon={<ShoppingBag className="size-5" />}
          title="No orders match this view"
          description="Place an order at /checkout or switch the status filter above to inspect past transactions."
        />
      ) : (
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Fulfillment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {list.orders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => void openOrder(o.id)}
                  className="cursor-pointer transition-colors hover:bg-muted/35"
                >
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold text-foreground">{o.orderNumber}</p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {new Date(o.createdAt).toLocaleString()} · {o.itemCount} item(s)
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{o.customerName}</p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {o.customerPhone}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{o.paymentMethodName}</p>
                    <p className="capitalize text-[11px] text-muted-foreground">
                      {o.paymentStatus.replace(/_/g, " ")}
                      {o.paymentReference ? ` · ${o.paymentReference}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={o.fulfillmentStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={o.status} />
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                    {formatMoneyMinor(o.totalMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {failed && (
        <AdminNotice tone="danger">
          The orders did not load.{" "}
          <button type="button" onClick={loadOrders} className="underline">
            Try again
          </button>
        </AdminNotice>
      )}

      {list && list.orders.length > 0 && (
        <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
          <span role="status">{list.orders.length} shown</span>
          {list.hasMore && (
            <button
              type="button"
              onClick={() => void loadMore()}
              aria-disabled={cannotLoadMore} // Not `disabled`: the button would lose the keyboard focus.
              className={`${adminBtnSecondary} aria-disabled:pointer-events-none aria-disabled:opacity-45`}
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          )}
        </div>
      )}

      {/* Slide-over Order Workbench + Printable Invoice */}
      {selected &&
        createPortal(
          <div
            data-admin-surface=""
            data-admin-theme={theme}
            className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
          >
            <div className="flex h-full w-full max-w-2xl flex-col border-l border-border bg-card text-foreground shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <div>
                  <h2 className="font-mono text-base font-semibold">{selected.orderNumber}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selected.customerName} · {selected.customerPhone} · {selected.customerEmail}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className={`${adminBtnSecondary} h-8 px-3 print:hidden`}
                  >
                    <Printer className="size-3.5" />
                    Invoice / Slip
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Close order"
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground print:hidden"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
                {notice && <AdminNotice>{notice}</AdminNotice>}

                {/* Task 3.5: Late payment on cancelled order alert */}
                {selected.needsRefundReview && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Refund needed — late online payment received</p>
                      <p className="mt-0.5">
                        Money arrived after this order was cancelled. The order was NOT re-opened;
                        refund the customer and record it below.
                      </p>
                    </div>
                  </div>
                )}

                {/* Task 3.4: Manual bKash/Nagad Approve or Reject */}
                {canWrite &&
                  selected.paymentStatus === "pending_verification" &&
                  selected.status !== "cancelled" &&
                  selected.status !== "refunded" && (
                    <div className="space-y-2.5 rounded-xl border border-foreground/30 bg-muted/40 p-4 text-xs print:hidden">
                      <div className="flex items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                          <ShieldCheck className="size-4" /> Manual Payment to Check
                        </p>
                        <span className="font-mono text-foreground">
                          {selected.paymentReference || "No TrxID"}
                          {selected.paymentSenderLast4
                            ? ` · From …${selected.paymentSenderLast4}`
                            : ""}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        Verify {formatMoneyMinor(selected.totalMinor)} received via{" "}
                        {selected.paymentMethodName}, then approve or reject (both notify the
                        customer).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            setNotice(null);
                            try {
                              const res = await fetch(
                                `/api/admin/orders/${selected.id}/verify-payment`,
                                {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ decision: "approve" }),
                                },
                              );
                              const data = await res.json();
                              if (!res.ok) {
                                setNotice(data.error || "Could not approve payment.");
                              } else {
                                setSelected(data.order);
                                setNextStatus(data.order.status);
                                setNextPayment(data.order.paymentStatus);
                                setNotice("Payment approved and buyer notified.");
                                loadOrders();
                              }
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className={adminBtnPrimary}
                        >
                          Approve payment
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            setNotice(null);
                            try {
                              const res = await fetch(
                                `/api/admin/orders/${selected.id}/verify-payment`,
                                {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ decision: "reject" }),
                                },
                              );
                              const data = await res.json();
                              if (!res.ok) {
                                setNotice(data.error || "Could not reject payment.");
                              } else {
                                setSelected(data.order);
                                setNextStatus(data.order.status);
                                setNextPayment(data.order.paymentStatus);
                                setNextFulfillment(data.order.fulfillmentStatus);
                                setNotice("Payment rejected, stock restored, and buyer notified.");
                                loadOrders();
                              }
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className={adminBtnDanger}
                        >
                          Reject payment
                        </button>
                      </div>
                    </div>
                  )}

                {/* Task 3.7: One-tap COD confirmation */}
                {canWrite &&
                  selected.paymentMethodCode === "cod" &&
                  selected.status === "on_hold" && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-foreground/30 bg-muted/40 p-4 text-xs print:hidden">
                      <div>
                        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                          <CheckCircle2 className="size-4" /> Cash on Delivery waiting confirmation
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          Call {selected.customerPhone} to confirm, then tap to unlock packing &amp;
                          courier dispatch.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          setSaving(true);
                          setNotice(null);
                          try {
                            const res = await fetch(
                              `/api/admin/orders/${selected.id}/confirm-cod`,
                              { method: "POST" },
                            );
                            const data = await res.json();
                            if (!res.ok) {
                              setNotice(data.error || "Could not confirm COD order.");
                            } else {
                              setSelected(data.order);
                              setNextStatus(data.order.status);
                              setNotice("COD order confirmed and buyer notified.");
                              loadOrders();
                            }
                          } finally {
                            setSaving(false);
                          }
                        }}
                        className={adminBtnPrimary}
                      >
                        Confirm COD
                      </button>
                    </div>
                  )}

                {/* Task 3.7: Phone History & Block controls */}
                {phoneHistory && (
                  <div className="space-y-2.5 rounded-xl border border-border p-4 text-xs print:hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-foreground">
                        Phone history ({phoneHistory.phone})
                      </p>
                      {phoneHistory.blocked && (
                        <AdminStatusPill label={`Blocked: ${phoneHistory.blockReason}`} tone="danger" />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-4 text-muted-foreground">
                      <span>Total: <strong className="text-foreground">{phoneHistory.total}</strong></span>
                      <span>Delivered: <strong className="text-foreground">{phoneHistory.delivered}</strong></span>
                      <span>Cancelled: <strong className="text-foreground">{phoneHistory.cancelled}</strong></span>
                      <span>Refused COD: <strong className="text-foreground">{phoneHistory.refused}</strong></span>
                      <span>Open COD: <strong className="text-foreground">{phoneHistory.openCod}</strong></span>
                    </div>
                    {canWrite && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {phoneHistory.blocked ? (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              setSaving(true);
                              try {
                                await fetch("/api/admin/blocked-phones", {
                                  method: "DELETE",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ phone: phoneHistory.phone }),
                                });
                                await openOrder(selected.id);
                                setNotice(`Unblocked ${phoneHistory.phone}.`);
                              } finally {
                                setSaving(false);
                              }
                            }}
                            className={adminBtnSecondary}
                          >
                            Unblock number
                          </button>
                        ) : (
                          <>
                            <input
                              value={blockReason}
                              onChange={(e) => setBlockReason(e.target.value)}
                              placeholder="Reason to block for COD (e.g. refused 2 parcels)"
                              className={`${adminInputClass} flex-1`}
                            />
                            <button
                              type="button"
                              disabled={saving || blockReason.trim().length < 3}
                              onClick={async () => {
                                setSaving(true);
                                try {
                                  const res = await fetch("/api/admin/blocked-phones", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      phone: phoneHistory.phone,
                                      reason: blockReason.trim(),
                                    }),
                                  });
                                  const data = await res.json();
                                  if (!res.ok) {
                                    setNotice(data.error || "Could not block number.");
                                  } else {
                                    await openOrder(selected.id);
                                    setNotice(`Blocked ${phoneHistory.phone} from future COD orders.`);
                                  }
                                } finally {
                                  setSaving(false);
                                }
                              }}
                              className={adminBtnDanger}
                            >
                              <Ban className="size-3" /> Block number
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {/* Address & Payment Ref */}
              <div className="grid gap-4 rounded-xl border border-border p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-medium text-muted-foreground">Shipping Address</p>
                  {selected.shippingAddress && (
                    <p className="mt-1 text-foreground">
                      {selected.shippingAddress.recipientName} ({selected.shippingAddress.phone})
                      <br />
                      {selected.shippingAddress.streetAddress}, {selected.shippingAddress.area}
                      <br />
                      {selected.shippingAddress.district}, {selected.shippingAddress.division}
                    </p>
                  )}
                  <p className="mt-1 text-muted-foreground">Method: {selected.shippingMethodName}</p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Payment</p>
                  <p className="mt-1 text-foreground">{selected.paymentMethodName}</p>
                  {selected.paymentReference && (
                    <p className="mt-0.5 font-medium text-foreground">
                      TrxID / Ref: {selected.paymentReference}
                      {selected.paymentSenderLast4
                        ? ` (From …${selected.paymentSenderLast4})`
                        : ""}
                    </p>
                  )}
                  {selected.customerNote && (
                    <p className="mt-2 text-muted-foreground">Note: {selected.customerNote}</p>
                  )}
                </div>
              </div>

              {/* Immutable Item Snapshots */}
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Line Item Snapshots
                </h3>
                <ul className="mt-2 divide-y divide-border/70 rounded-xl border border-border px-4 text-sm">
                  {selected.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="font-medium">{item.productNameSnapshot}</p>
                        <p className="text-xs text-muted-foreground">
                          Size {item.sizeSnapshot} · {item.skuSnapshot} ·{" "}
                          {formatMoneyMinor(item.unitPriceMinor)} × {item.quantity}
                        </p>
                      </div>
                      <span className="font-medium tabular-nums">
                        {formatMoneyMinor(item.lineTotalMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-3 space-y-1 px-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Subtotal</dt>
                    <dd className="tabular-nums">{formatMoneyMinor(selected.subtotalMinor)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Shipping</dt>
                    <dd className="tabular-nums">{formatMoneyMinor(selected.shippingMinor)}</dd>
                  </div>
                  {selected.taxMinor > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Tax</dt>
                      <dd className="tabular-nums">{formatMoneyMinor(selected.taxMinor)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
                    <dt>Total</dt>
                    <dd className="tabular-nums">{formatMoneyMinor(selected.totalMinor)}</dd>
                  </div>
                </dl>
              </div>

              {/* Admin Mutation Controls */}
              {canWrite && (
                <form
                  onSubmit={handleUpdateOrder}
                  className="space-y-4 rounded-xl border border-border bg-muted/20 p-4 print:hidden"
                >
                  <h3 className="text-sm font-medium">Update Status, Dispatch & Notes</h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                      Order Status
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value)}
                        className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                      >
                        {ORDER_STATUSES.filter((s) => canRefund || s !== "refunded").map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                      Payment Status
                      <select
                        value={nextPayment}
                        onChange={(e) => setNextPayment(e.target.value)}
                        className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                      >
                        {PAYMENT_STATUSES.filter(
                          (s) => canRefund || (s !== "refunded" && s !== "partially_refunded"),
                        ).map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                      Fulfillment
                      <select
                        value={nextFulfillment}
                        onChange={(e) => setNextFulfillment(e.target.value)}
                        className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                      >
                        {FULFILLMENT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                      Courier (optional dispatch)
                      <input
                        value={courierName}
                        onChange={(e) => setCourierName(e.target.value)}
                        placeholder="e.g. Pathao, Steadfast, RedX"
                        className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                      Tracking Number
                      <input
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                        placeholder="e.g. PTH-998821"
                        className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                      />
                    </label>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Add staff note or customer update…"
                      className="w-full rounded-lg border border-border bg-background p-2.5 text-xs text-foreground"
                    />
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={noteCustomerVisible}
                        onChange={(e) => setNoteCustomerVisible(e.target.checked)}
                        className="accent-foreground"
                      />
                      Visible to customer on order tracker
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className={adminBtnPrimary}
                  >
                    {saving ? "Saving…" : "Save order changes"}
                  </button>
                </form>
              )}

              {/* Phase 3 Courier Provider Adapter Dispatch */}
              {canWrite && (
                <div className="space-y-3 rounded-xl border border-border p-4 text-xs print:hidden">
                  <h3 className="text-sm font-medium">Bangladesh Courier Adapter Dispatch</h3>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <select
                      value={courierProvider}
                      onChange={(e) =>
                        setCourierProvider(
                          e.target.value as "steadfast" | "pathao" | "redx" | "manual",
                        )
                      }
                      className="h-9 rounded-lg border border-border bg-background px-2.5"
                    >
                      <option value="steadfast">Steadfast Courier</option>
                      <option value="pathao">Pathao Courier</option>
                      <option value="redx">RedX Delivery</option>
                      <option value="manual">Manual Courier</option>
                    </select>
                    <select
                      value={courierMode}
                      onChange={(e) => setCourierMode(e.target.value as "auto" | "sandbox" | "live")}
                      className="h-9 rounded-lg border border-border bg-background px-2.5"
                    >
                      <option value="auto">Auto (Live if configured, else Sandbox)</option>
                      <option value="sandbox">Sandbox Simulation</option>
                      <option value="live">Require Live API</option>
                    </select>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        setSaving(true);
                        setNotice(null);
                        try {
                          const res = await fetch(`/api/admin/orders/${selected.id}/courier`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              provider: courierProvider,
                              mode: courierMode,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            setNotice(data.error || "Courier dispatch failed.");
                          } else if (data.simulated) {
                            setNotice(
                              data.preview?.note ||
                                "Sandbox preview only — order status was not changed.",
                            );
                          } else {
                            setSelected(data.order);
                            setNotice(
                              data.needsChecking
                                ? `Parcel submitted (${data.dispatchMode}) — Tracking needs checking.`
                                : `Dispatched (${data.dispatchMode}) — Tracking: ${data.shipment?.trackingNumber}`,
                            );
                            loadOrders();
                          }
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className={adminBtnPrimary}
                    >
                      Dispatch parcel
                    </button>
                  </div>
                </div>
              )}

              {/* Phase 2 Partial / Full Refund Ledger */}
              {canRefund && (
                <div className="space-y-3 rounded-xl border border-border p-4 text-xs print:hidden">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">Partial / Full Refund Ledger</h3>
                    <span className="tabular-nums text-muted-foreground">
                      Refunded:{" "}
                      {formatMoneyMinor(
                        (selected.refundedMinor ?? 0) + (selected.giftCardRefundedMinor ?? 0),
                      )}{" "}
                      /{" "}
                      {formatMoneyMinor(
                        selected.totalMinor + (selected.giftCardMinor ?? 0),
                      )}
                    </span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <input
                      type="number"
                      min="1"
                      value={refundAmountBdt}
                      onChange={(e) => setRefundAmountBdt(e.target.value)}
                      placeholder="Amount (BDT ৳)"
                      className="h-9 rounded-lg border border-border bg-background px-3 tabular-nums"
                    />
                    <input
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Reason (e.g. partial return)"
                      className="h-9 rounded-lg border border-border bg-background px-3 sm:col-span-2"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={refundRestockAll}
                        onChange={(e) => setRefundRestockAll(e.target.checked)}
                        className="accent-foreground"
                      />
                      Restore all un-restocked line items to inventory
                    </label>
                    <button
                      type="button"
                      disabled={saving || !refundAmountBdt.trim() || !refundReason.trim()}
                      onClick={async () => {
                        setSaving(true);
                        setNotice(null);
                        try {
                          const res = await fetch(`/api/admin/orders/${selected.id}/refund`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              amountMinor: Math.round(Number(refundAmountBdt) * 100),
                              reason: refundReason,
                              restockAll: refundRestockAll,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            setNotice(data.error || "Refund failed.");
                          } else {
                            setSelected(data.order);
                            setRefundAmountBdt("");
                            setRefundReason("");
                            setNotice("Refund recorded in ledger & customer notified.");
                            loadOrders();
                          }
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className={adminBtnDanger}
                    >
                      Record refund
                    </button>
                  </div>
                  {selected.refunds && selected.refunds.length > 0 && (
                    <ul className="space-y-1.5 border-t border-border/60 pt-2">
                      {selected.refunds.map((rf) => (
                        <li key={rf.id} className="flex justify-between text-muted-foreground">
                          <span>
                            {formatMoneyMinor(rf.amountMinor)} — {rf.reason}
                            {rf.restocked ? " (restocked)" : ""}
                          </span>
                          <span>{new Date(rf.createdAt).toLocaleDateString()}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Shipments & Activity Timeline */}
              {selected.shipments.length > 0 && (
                <div>
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    <Truck className="size-3.5" /> Shipments
                  </h3>
                  <ul className="mt-2 space-y-2 text-xs">
                    {selected.shipments.map((s) => (
                      <li key={s.id} className="rounded-lg border border-border px-3 py-2">
                        <span className="font-medium">{s.courierName}</span> · {s.trackingNumber}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Activity Log
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {selected.events.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex justify-between gap-4 rounded-lg border border-border/60 px-3 py-2"
                    >
                      <span>
                        {ev.message}
                        {ev.visibleToCustomer && (
                          <span className="ml-2 text-[10px] text-muted-foreground">(Customer)</span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
