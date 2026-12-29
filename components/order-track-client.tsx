"use client";

import * as React from "react";
import { Package, Truck } from "lucide-react";
import { formatMoneyMinor } from "@/lib/domain/money";

interface TrackedOrder {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethodName: string;
  shippingMethodName: string;
  totalMinor: number;
  createdAt: string;
  maskedCustomerName?: string;
  maskedCustomerPhone?: string;
  items: {
    id: string;
    productNameSnapshot: string;
    sizeSnapshot: string;
    quantity: number;
    lineTotalMinor: number;
  }[];
  shipments: {
    id: string;
    courierName: string;
    trackingNumber: string;
    trackingUrl: string | null;
    dispatchedAt: string | null;
  }[];
  events: { id: string; message: string; createdAt: string }[];
}

const TRACK_STEPS = ["Received", "Confirmed", "Packed", "On the way", "Delivered"] as const;

function currentTrackStepIndex(order: TrackedOrder): number {
  if (order.fulfillmentStatus === "delivered" || order.status === "completed") return 4;
  if (order.fulfillmentStatus === "shipped") return 3;
  if (order.fulfillmentStatus === "packing") return 2;
  if (order.status === "processing") return 1;
  return 0;
}

export function OrderTrackClient({ initialOrderNumber = "" }: { initialOrderNumber?: string }) {
  const [orderNumber, setOrderNumber] = React.useState(initialOrderNumber);
  const [contact, setContact] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [order, setOrder] = React.useState<TrackedOrder | null>(null);

  const handleTrack = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      const res = await fetch("/api/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber, contact }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Order not found.");
        return;
      }
      setOrder(data.order);
    } catch {
      setError("Network error while looking up order.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-medium tracking-tight">Track Order</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Enter your DRIP 4 order number and the phone number or email used during checkout.
      </p>

      <form onSubmit={handleTrack} className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
          Order Number
          <input
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="D4-20261228-XXXX"
            className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm uppercase text-foreground focus:border-foreground focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
          Phone or Email
          <input
            required
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="017XXXXXXXX or you@example.com"
            className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="h-11 rounded-full bg-foreground px-6 text-sm font-medium text-background sm:col-span-2 disabled:opacity-50"
        >
          {loading ? "Searching…" : "Look up order"}
        </button>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          {error}
        </p>
      )}

      {order && (
        <div className="mt-8 space-y-6 rounded-2xl border border-border p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/70 pb-4">
            <div>
              <h2 className="text-xl font-medium">{order.orderNumber}</h2>
              {(order.maskedCustomerName || order.maskedCustomerPhone) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {[order.maskedCustomerName, order.maskedCustomerPhone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium capitalize">
              {order.status.replace(/_/g, " ")}
            </span>
          </div>

          {/* Layout 7: 5-Step Progress Line */}
          {order.status !== "cancelled" && order.status !== "failed" && order.status !== "refunded" && (
            <ol
              aria-label="Order progress"
              className="grid grid-cols-5 gap-1.5 text-center text-[11px]"
            >
              {TRACK_STEPS.map((label, idx) => {
                const activeIdx = currentTrackStepIndex(order);
                const done = idx <= activeIdx;
                return (
                  <li key={label} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`flex size-6 items-center justify-center rounded-full text-[10px] font-semibold ${
                        done
                          ? "bg-foreground text-background"
                          : "border border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className={done ? "font-medium text-foreground" : "text-muted-foreground"}>
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Payment</p>
              <p className="mt-0.5 font-medium capitalize">
                {order.paymentStatus.replace(/_/g, " ")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Fulfillment</p>
              <p className="mt-0.5 font-medium capitalize">
                {order.fulfillmentStatus.replace(/_/g, " ")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="mt-0.5 font-semibold tabular-nums">
                {formatMoneyMinor(order.totalMinor)}
              </p>
            </div>
          </div>

          {order.shipments.length > 0 && (
            <div className="rounded-xl bg-muted/40 p-4 text-sm">
              <p className="inline-flex items-center gap-1.5 font-medium">
                <Truck className="size-4" /> Shipment Tracking
              </p>
              {order.shipments.map((s) => (
                <div key={s.id} className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {s.courierName} · Tracking:{" "}
                    <span className="font-medium text-foreground">{s.trackingNumber}</span>
                  </span>
                  {s.trackingUrl && (
                    <a
                      href={s.trackingUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-medium text-foreground underline"
                    >
                      Open courier link
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <Package className="size-3.5" /> Items
            </p>
            <ul className="mt-2 divide-y divide-border/60 text-sm">
              {order.items.map((i) => (
                <li key={i.id} className="flex justify-between py-2">
                  <span>
                    {i.productNameSnapshot} ({i.sizeSnapshot}) × {i.quantity}
                  </span>
                  <span className="tabular-nums">{formatMoneyMinor(i.lineTotalMinor)}</span>
                </li>
              ))}
            </ul>
          </div>

          {order.events.length > 0 && (
            <div className="border-t border-border/70 pt-4">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Updates
              </p>
              <ul className="mt-2 space-y-2 text-xs">
                {order.events.map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-4 text-muted-foreground">
                    <span className="text-foreground">{ev.message}</span>
                    <span className="shrink-0 tabular-nums">
                      {new Date(ev.createdAt).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
