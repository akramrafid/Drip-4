"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Package,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { NEW_SMS_CODE } from "@/lib/copy/limits";
import { formatMoneyMinor } from "@/lib/domain/money";

interface OrderDetailView {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethodCode: string;
  paymentMethodName: string;
  paymentReference: string | null;
  paymentSenderLast4: string | null;
  shippingMethodName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subtotalMinor: number;
  discountMinor: number;
  loyaltyDiscountMinor: number;
  giftCardMinor: number;
  shippingMinor: number;
  taxMinor: number;
  totalMinor: number;
  couponCode: string | null;
  giftCardCode: string | null;
  loyaltyPointsPending: number;
  deliveredAt: string | null;
  createdAt: string;
  shippingAddress: {
    recipientName: string;
    phone: string;
    division: string;
    district: string;
    area: string;
    streetAddress: string;
    postalCode?: string;
  } | null;
  items: {
    id: string;
    productId: string | null;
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
    trackingUrl: string | null;
    status: string;
    dispatchedAt: string | null;
    deliveredAt: string | null;
  }[];
  events: {
    id: string;
    type: string;
    message: string;
    createdAt: string;
  }[];
}

export function OrderConfirmationClient({
  order: initialOrder,
  accessKey,
  paymentCallbackStatus,
  paymentGuide,
  support,
  exchangeSizesByProductId,
}: {
  order: OrderDetailView;
  accessKey: string;
  paymentCallbackStatus: string | null;
  paymentGuide: {
    accountNumber: string | null;
    actionLabel: string;
    instructions: string | null;
  } | null;
  support: {
    phone: string;
    whatsapp: string;
    email: string;
    returnWindowDays: number;
  };
  exchangeSizesByProductId: Record<string, string[]>;
}) {
  const [orderStatus, setOrderStatus] = React.useState(initialOrder.status);
  const [fulfillmentStatus, setFulfillmentStatus] = React.useState(initialOrder.fulfillmentStatus);
  const [cancelBusy, setCancelBusy] = React.useState(false);
  const [cancelMsg, setCancelMsg] = React.useState<string | null>(null);
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState("");
  const [otpMsg, setOtpMsg] = React.useState<string | null>(null);
  const [otpBusy, setOtpBusy] = React.useState(false);

  // Guest Return / Exchange state
  const [returnType, setReturnType] = React.useState<"return" | "exchange">("exchange");
  const [selectedItemId, setSelectedItemId] = React.useState(initialOrder.items[0]?.id ?? "");
  const [returnQty, setReturnQty] = React.useState(1);
  const [exchangeSize, setExchangeSize] = React.useState("");
  const [returnReason, setReturnReason] = React.useState("");
  const [returnBusy, setReturnBusy] = React.useState(false);
  const [returnMsg, setReturnMsg] = React.useState<string | null>(null);
  const [returnErr, setReturnErr] = React.useState<string | null>(null);

  const isCodWaiting =
    initialOrder.paymentMethodCode === "cod" && orderStatus === "on_hold";
  const isManualPending =
    initialOrder.paymentStatus === "pending_verification" &&
    (initialOrder.paymentMethodCode === "manual_bkash" ||
      initialOrder.paymentMethodCode === "manual_nagad" ||
      initialOrder.paymentMethodCode === "manual_bank");
  const canSelfCancel =
    fulfillmentStatus === "unfulfilled" &&
    orderStatus !== "cancelled" &&
    orderStatus !== "failed" &&
    orderStatus !== "refunded" &&
    orderStatus !== "completed";

  const handleGuestCancel = async () => {
    setCancelBusy(true);
    setCancelMsg(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(initialOrder.orderNumber)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: accessKey, reason: "Cancelled by customer from order page" }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setCancelMsg(data.error || "Could not cancel order.");
      } else {
        setOrderStatus("cancelled");
        setFulfillmentStatus("cancelled");
        setCancelMsg("Your order has been cancelled and reserved items were released.");
      }
    } finally {
      setCancelBusy(false);
    }
  };

  const isDelivered =
    fulfillmentStatus === "delivered" ||
    orderStatus === "completed" ||
    Boolean(initialOrder.deliveredAt);

  const selectedLine = initialOrder.items.find((i) => i.id === selectedItemId);
  const availableSizes = selectedLine?.productId
    ? exchangeSizesByProductId[selectedLine.productId] ?? []
    : [];

  const handleSendOtp = async () => {
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(initialOrder.orderNumber)}/confirm-cod`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: accessKey, action: "send_otp" }),
        },
      );
      const data = await res.json();
      // Refused after several codes: one of them is on the phone, so the field must be there for it.
      if (res.ok || res.status === 429) setOtpSent(true);
      if (!res.ok) {
        setOtpMsg(data.error || "Could not send code.");
      } else {
        setOtpMsg(`A 6-digit confirmation code was sent via SMS to ${initialOrder.customerPhone}.`);
      }
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(initialOrder.orderNumber)}/confirm-cod`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: accessKey,
            action: "verify_otp",
            code: otpCode,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setOtpMsg(data.error || "Code did not match.");
      } else {
        setOrderStatus(data.status || "processing");
        setOtpMsg("Order confirmed! We are preparing your parcel.");
      }
    } finally {
      setOtpBusy(false);
    }
  };

  const handleGuestReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setReturnBusy(true);
    setReturnErr(null);
    setReturnMsg(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(initialOrder.orderNumber)}/return`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: accessKey,
            type: returnType,
            reason: returnReason,
            items: selectedLine
              ? [
                  {
                    orderItemId: selectedLine.id,
                    quantity: returnQty,
                    ...(returnType === "exchange" && exchangeSize
                      ? { exchangeSize }
                      : {}),
                  },
                ]
              : undefined,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setReturnErr(data.error || "Could not submit request.");
        return;
      }
      setReturnMsg(
        `Your ${returnType} request has been submitted. Our team will follow up on ${initialOrder.customerPhone}.`,
      );
      setReturnReason("");
    } finally {
      setReturnBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="rounded-2xl border border-border bg-background p-6 sm:p-10">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              <CheckCircle2 className="size-4" />
              <span>Order saved</span>
            </div>
            <h1 className="mt-2 font-mono text-2xl font-medium tracking-tight sm:text-3xl">
              {initialOrder.orderNumber}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Thank you, {initialOrder.customerName}. Save or bookmark this private page to check
              your order anytime.
            </p>
            {initialOrder.loyaltyPointsPending > 0 && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
                <Sparkles className="size-3.5" />
                You will get {initialOrder.loyaltyPointsPending} points after delivery.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted print:hidden"
          >
            <Printer className="size-3.5" />
            Print receipt
          </button>
        </div>

        {/* SSLCommerz return notice */}
        {paymentCallbackStatus === "success" && initialOrder.paymentStatus !== "paid" && (
          <div className="mt-5 rounded-xl border border-border bg-muted/40 p-4 text-xs text-foreground">
            <p className="font-medium">Payment received — confirming with bank</p>
            <p className="mt-1 text-muted-foreground">
              We are completing verification with SSLCommerz. Refresh this page in a moment to see
              your paid confirmation.
            </p>
          </div>
        )}
        {(paymentCallbackStatus === "fail" || paymentCallbackStatus === "cancel") && (
          <div className="mt-5 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
            <p className="font-medium">
              Online payment was {paymentCallbackStatus === "cancel" ? "cancelled" : "not completed"}.
            </p>
            <p className="mt-1">
              Your items were released back to stock. You can place a new order anytime.
            </p>
          </div>
        )}

        {/* What happens next */}
        <div className="mt-6 rounded-xl border border-border/80 bg-muted/30 p-4 text-sm">
          <div className="flex items-start gap-3">
            {isCodWaiting ? (
              <Clock className="mt-0.5 size-4 shrink-0 text-foreground" />
            ) : (
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-foreground" />
            )}
            <div className="flex-1 space-y-2">
              <p className="font-medium text-foreground">What happens next</p>
              {isCodWaiting ? (
                <>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Your Cash on Delivery order is waiting for confirmation. We will call or
                    message {initialOrder.customerPhone} before dispatching — or you can confirm
                    right now with an SMS code.
                  </p>
                  <div className="pt-1 print:hidden">
                    {!otpSent ? (
                      <button
                        type="button"
                        disabled={otpBusy}
                        onClick={() => void handleSendOtp()}
                        className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background disabled:opacity-50"
                      >
                        {otpBusy ? "Sending code…" : "Confirm now via SMS code"}
                      </button>
                    ) : (
                      <form onSubmit={handleVerifyOtp} className="flex flex-wrap gap-2">
                        <input
                          required
                          inputMode="numeric"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          placeholder="6-digit SMS code"
                          className="h-9 w-40 rounded-full border border-border bg-background px-3.5 text-xs tracking-widest text-foreground"
                        />
                        <button
                          type="submit"
                          disabled={otpBusy}
                          className="h-9 rounded-full bg-foreground px-4 text-xs font-medium text-background disabled:opacity-50"
                        >
                          Verify & Confirm
                        </button>
                        <button
                          type="button"
                          disabled={otpBusy}
                          onClick={() => void handleSendOtp()}
                          className="h-9 px-2 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
                        >
                          {NEW_SMS_CODE}
                        </button>
                      </form>
                    )}
                    {otpMsg && <p className="mt-2 text-xs text-foreground">{otpMsg}</p>}
                  </div>
                </>
              ) : isManualPending ? (
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    We received your {initialOrder.paymentMethodName} reference
                    {initialOrder.paymentReference ? ` (${initialOrder.paymentReference})` : ""}.
                    Our team will check it and send you an SMS as soon as it is approved.
                  </p>
                  {paymentGuide?.accountNumber && (
                    <p className="text-foreground">
                      {paymentGuide.actionLabel} number: {paymentGuide.accountNumber} · Amount:{" "}
                      {formatMoneyMinor(initialOrder.totalMinor)}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  We will pack your pieces carefully and send your courier tracking number by SMS
                  to {initialOrder.customerPhone} as soon as it leaves our studio.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Status Grid */}
        <div className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Order status</p>
            <p className="mt-1 font-medium capitalize">{orderStatus.replace(/_/g, " ")}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Payment</p>
            <p className="mt-1 font-medium">
              {initialOrder.paymentMethodName} ({initialOrder.paymentStatus.replace(/_/g, " ")})
            </p>
            {initialOrder.paymentReference && (
              <p className="text-xs text-muted-foreground">
                TrxID: {initialOrder.paymentReference}
                {initialOrder.paymentSenderLast4 ? ` · From …${initialOrder.paymentSenderLast4}` : ""}
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Delivery</p>
            <p className="mt-1 font-medium">{initialOrder.shippingMethodName}</p>
            <p className="text-xs capitalize text-muted-foreground">
              {initialOrder.fulfillmentStatus.replace(/_/g, " ")}
            </p>
          </div>
        </div>

        {/* Delivery Address */}
        {initialOrder.shippingAddress && (
          <div className="mt-6 border-t border-border/70 pt-5 text-sm">
            <p className="text-xs font-medium text-muted-foreground">Delivery address</p>
            <p className="mt-1 text-foreground">
              {initialOrder.shippingAddress.recipientName} · {initialOrder.shippingAddress.phone}
            </p>
            <p className="text-xs text-muted-foreground">
              {initialOrder.shippingAddress.streetAddress}, {initialOrder.shippingAddress.area},{" "}
              {initialOrder.shippingAddress.district}, {initialOrder.shippingAddress.division}
              {initialOrder.shippingAddress.postalCode
                ? ` ${initialOrder.shippingAddress.postalCode}`
                : ""}
            </p>
          </div>
        )}

        {/* Shipments */}
        {initialOrder.shipments.length > 0 && (
          <div className="mt-6 border-t border-border/70 pt-5">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Truck className="size-4" /> Courier tracking
            </h2>
            <ul className="mt-2 space-y-2 text-xs">
              {initialOrder.shipments.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5"
                >
                  <div>
                    <span className="font-medium text-foreground">{s.courierName}</span> ·{" "}
                    <span className="font-mono">{s.trackingNumber}</span>
                  </div>
                  {s.trackingUrl && (
                    <a
                      href={s.trackingUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-medium underline"
                    >
                      Track parcel
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Items & Totals */}
        <div className="mt-6 border-t border-border/70 pt-6">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
            <Package className="size-4" /> Your items
          </h2>
          <ul className="mt-3 divide-y divide-border/60">
            {initialOrder.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-medium text-foreground">{item.productNameSnapshot}</p>
                  <p className="text-xs text-muted-foreground">
                    Size {item.sizeSnapshot} · {formatMoneyMinor(item.unitPriceMinor)} × {item.quantity}
                  </p>
                </div>
                <span className="font-medium tabular-nums">
                  {formatMoneyMinor(item.lineTotalMinor)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 space-y-2 border-t border-border/70 pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatMoneyMinor(initialOrder.subtotalMinor)}</dd>
            </div>
            {initialOrder.discountMinor > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  Coupon{initialOrder.couponCode ? ` (${initialOrder.couponCode})` : ""}
                </dt>
                <dd className="tabular-nums">-{formatMoneyMinor(initialOrder.discountMinor)}</dd>
              </div>
            )}
            {initialOrder.loyaltyDiscountMinor > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Loyalty credit</dt>
                <dd className="tabular-nums">
                  -{formatMoneyMinor(initialOrder.loyaltyDiscountMinor)}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="tabular-nums">
                {initialOrder.shippingMinor === 0
                  ? "Free"
                  : formatMoneyMinor(initialOrder.shippingMinor)}
              </dd>
            </div>
            {initialOrder.taxMinor > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="tabular-nums">{formatMoneyMinor(initialOrder.taxMinor)}</dd>
              </div>
            )}
            {initialOrder.giftCardMinor > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  Gift card{initialOrder.giftCardCode ? ` (${initialOrder.giftCardCode})` : ""}
                </dt>
                <dd className="tabular-nums">-{formatMoneyMinor(initialOrder.giftCardMinor)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
              <dt>
                {initialOrder.paymentStatus === "paid" ? "Total Paid" : "Total Due"}
              </dt>
              <dd className="tabular-nums">{formatMoneyMinor(initialOrder.totalMinor)}</dd>
            </div>
          </dl>
        </div>

        {/* Task 3.9: Guest Return / Exchange Request (available once delivered) */}
        {isDelivered && (
          <section className="mt-8 rounded-xl border border-border p-5 print:hidden">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
              <RotateCcw className="size-4" /> Need a size exchange or return?
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              You can request a return or size exchange within {support.returnWindowDays} days of
              delivery directly from this page — no account required.
            </p>
            <form onSubmit={handleGuestReturn} className="mt-4 space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-muted-foreground">
                  Request type
                  <select
                    value={returnType}
                    onChange={(e) => setReturnType(e.target.value as "return" | "exchange")}
                    className="h-9 rounded-lg border border-border bg-background px-2.5 text-foreground"
                  >
                    <option value="exchange">Size exchange</option>
                    <option value="return">Return for refund</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-muted-foreground sm:col-span-2">
                  Item
                  <select
                    value={selectedItemId}
                    onChange={(e) => setSelectedItemId(e.target.value)}
                    className="h-9 rounded-lg border border-border bg-background px-2.5 text-foreground"
                  >
                    {initialOrder.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.productNameSnapshot} (Size {item.sizeSnapshot} × {item.quantity})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-muted-foreground">
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={selectedLine?.quantity ?? 1}
                    value={returnQty}
                    onChange={(e) => setReturnQty(Math.max(1, Number(e.target.value) || 1))}
                    className="h-9 rounded-lg border border-border bg-background px-3 text-foreground"
                  />
                </label>
                {returnType === "exchange" && (
                  <label className="flex flex-col gap-1 text-muted-foreground sm:col-span-2">
                    Replacement size
                    {availableSizes.length > 0 ? (
                      <select
                        required
                        value={exchangeSize}
                        onChange={(e) => setExchangeSize(e.target.value)}
                        className="h-9 rounded-lg border border-border bg-background px-2.5 text-foreground"
                      >
                        <option value="">Choose new size…</option>
                        {availableSizes.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        required
                        value={exchangeSize}
                        onChange={(e) => setExchangeSize(e.target.value)}
                        placeholder="e.g. L"
                        className="h-9 rounded-lg border border-border bg-background px-3 text-foreground"
                      />
                    )}
                  </label>
                )}
              </div>
              <label className="flex flex-col gap-1 text-muted-foreground">
                Reason
                <textarea
                  required
                  rows={2}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="Tell us what went wrong or which size you need…"
                  className="rounded-lg border border-border bg-background p-2.5 text-foreground"
                />
              </label>
              {returnErr && <p className="text-destructive">{returnErr}</p>}
              {returnMsg && <p className="font-medium text-foreground">{returnMsg}</p>}
              <button
                type="submit"
                disabled={returnBusy}
                className="rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background disabled:opacity-50"
              >
                {returnBusy ? "Submitting…" : `Request ${returnType}`}
              </button>
            </form>
          </section>
        )}

        {/* Help & Support */}
        {(support.phone || support.whatsapp || support.email) && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
            <HelpCircle className="size-4 shrink-0 text-foreground" />
            <span>Need help with this order?</span>
            {support.phone && (
              <a href={`tel:${support.phone}`} className="font-medium text-foreground underline">
                Call {support.phone}
              </a>
            )}
            {support.whatsapp && (
              <a
                href={`https://wa.me/${support.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi DRIP 4, I have a question about order ${initialOrder.orderNumber}`)}`}
                target="_blank"
                rel="noreferrer noopener"
                className="font-medium text-foreground underline"
              >
                WhatsApp
              </a>
            )}
            {support.email && (
              <a href={`mailto:${support.email}`} className="font-medium text-foreground underline">
                {support.email}
              </a>
            )}
          </div>
        )}

        {/* Actions */}
        {cancelMsg && (
          <p className="mt-5 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-xs text-foreground">
            {cancelMsg}
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-3 print:hidden">
          <Link
            href="/shop"
            className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
          >
            Continue shopping
          </Link>
          <Link
            href={`/orders/track?order=${encodeURIComponent(initialOrder.orderNumber)}`}
            className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Track order
          </Link>
          {canSelfCancel && (
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => void handleGuestCancel()}
              className="rounded-full border border-destructive/40 px-4 py-2.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-45"
            >
              {cancelBusy ? "Cancelling…" : "Cancel order"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
