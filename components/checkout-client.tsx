"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Gift, Lock, Printer, Sparkles, Tag, Truck } from "lucide-react";
import { useStore } from "@/components/store-shell";
import { formatMoneyMinor } from "@/lib/domain/money";
import {
  calculateAuthoritativeTotals,
  type AuthoritativeTotals,
  type ShippingZoneConfig,
  type TaxConfigInput,
} from "@/lib/domain/pricing";

const BD_DIVISIONS = [
  "Dhaka",
  "Chattogram",
  "Rajshahi",
  "Khulna",
  "Sylhet",
  "Barishal",
  "Rangpur",
  "Mymensingh",
];

interface PaymentMethodRow {
  id: string;
  code: string;
  name: string;
  description: string;
  instructions: string | null;
  accountDetails: string | null;
  requiresReference: boolean;
}

interface PlacedOrderReceipt {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethodName: string;
  paymentReference: string | null;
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
  loyaltyPointsPending?: number;
  createdAt: string;
  items: {
    id: string;
    productNameSnapshot: string;
    skuSnapshot: string;
    sizeSnapshot: string;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
  }[];
}

export function CheckoutClient() {
  const { cart, refreshCart, auth } = useStore();
  const [zones, setZones] = React.useState<ShippingZoneConfig[]>([]);
  const [tax, setTax] = React.useState<TaxConfigInput>({
    enabled: false,
    mode: "inclusive",
    rateBps: 0,
    applyToShipping: false,
    label: "VAT",
  });
  const [payments, setPayments] = React.useState<PaymentMethodRow[]>([]);
  const [featureFlags, setFeatureFlags] = React.useState<Record<string, boolean>>({});
  const [loyalty, setLoyalty] = React.useState<{
    balance: number;
    pointValueMinor: number;
    enabled: boolean;
  } | null>(null);
  const [loadingConfig, setLoadingConfig] = React.useState(true);
  const [reservedUntil, setReservedUntil] = React.useState<string | null>(null);

  const [customerNameInput, setCustomerNameInput] = React.useState<string | null>(null);
  const [customerEmailInput, setCustomerEmailInput] = React.useState<string | null>(null);
  const customerName = customerNameInput ?? auth.user?.fullName ?? "";
  const customerEmail = customerEmailInput ?? auth.user?.email ?? "";
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [division, setDivision] = React.useState("Dhaka");
  const [district, setDistrict] = React.useState("Dhaka");
  const [area, setArea] = React.useState("");
  const [streetAddress, setStreetAddress] = React.useState("");
  const [postalCode, setPostalCode] = React.useState("");
  const [shippingZoneId, setShippingZoneId] = React.useState("");
  const [paymentMethodCode, setPaymentMethodCode] = React.useState("cod");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [customerNote, setCustomerNote] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(true);

  // Promotions & extensions state
  const [couponInput, setCouponInput] = React.useState("");
  const [appliedCoupon, setAppliedCoupon] = React.useState<string | null>(null);
  const [giftCardInput, setGiftCardInput] = React.useState("");
  const [appliedGiftCard, setAppliedGiftCard] = React.useState<string | null>(null);
  const [loyaltyPointsInput, setLoyaltyPointsInput] = React.useState(0);
  const [quoteState, setQuoteState] = React.useState<{
    key: string;
    totals: AuthoritativeTotals;
  } | null>(null);
  const [promoMsg, setPromoMsg] = React.useState<string | null>(null);
  const [promoError, setPromoError] = React.useState<string | null>(null);
  const [quoting, setQuoting] = React.useState(false);
  const quoteSeqRef = React.useRef(0);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [receipt, setReceipt] = React.useState<PlacedOrderReceipt | null>(null);
  const idempotencyKeyRef = React.useRef<string>("");

  React.useEffect(() => {
    let active = true;
    idempotencyKeyRef.current = `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    fetch("/api/checkout", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const z = (data.shippingZones ?? []) as ShippingZoneConfig[];
        const p = (data.paymentMethods ?? []) as PaymentMethodRow[];
        setZones(z);
        setPayments(p);
        if (data.tax) setTax(data.tax);
        if (data.featureFlags) setFeatureFlags(data.featureFlags);
        if (data.loyalty) setLoyalty(data.loyalty);
        if (z[0]) setShippingZoneId(z[0].id);
        if (p[0]) setPaymentMethodCode(p[0].code);
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });

    // Reserve current bag items during checkout session
    fetch("/api/checkout/reserve", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.reserved && data?.expiresAt) {
          setReservedUntil(data.expiresAt);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const selectedZone = zones.find((z) => z.id === shippingZoneId) ?? zones[0];
  const selectedPayment = payments.find((p) => p.code === paymentMethodCode) ?? payments[0];

  const bagSignature = React.useMemo(
    () =>
      (cart?.items ?? [])
        .map((i) => `${i.variantId}:${i.quantity}:${i.unitPriceMinor}`)
        .sort()
        .join("|"),
    [cart?.items],
  );

  const currentQuoteKey = React.useMemo(
    () =>
      JSON.stringify({
        bagSignature,
        zoneId: selectedZone?.id ?? "",
        coupon: appliedCoupon ?? "",
        giftCard: appliedGiftCard ?? "",
        loyaltyPts: loyaltyPointsInput,
        email: customerEmail.trim().toLowerCase(),
      }),
    [bagSignature, selectedZone?.id, appliedCoupon, appliedGiftCard, loyaltyPointsInput, customerEmail],
  );

  const requestAuthoritativeQuote = React.useCallback(
    async (opts?: {
      zoneId?: string;
      coupon?: string | null;
      giftCard?: string | null;
      loyaltyPts?: number;
      showSuccessMsg?: boolean;
    }) => {
      const zId = opts?.zoneId ?? selectedZone?.id;
      if (!zId || !cart || cart.items.length === 0) return;
      const couponToTry = opts?.coupon !== undefined ? opts.coupon : appliedCoupon;
      const giftToTry = opts?.giftCard !== undefined ? opts.giftCard : appliedGiftCard;
      const ptsToTry = opts?.loyaltyPts !== undefined ? opts.loyaltyPts : loyaltyPointsInput;
      const targetKey = JSON.stringify({
        bagSignature,
        zoneId: zId,
        coupon: couponToTry ?? "",
        giftCard: giftToTry ?? "",
        loyaltyPts: ptsToTry,
        email: customerEmail.trim().toLowerCase(),
      });
      const seq = ++quoteSeqRef.current;
      setQuoting(true);
      setPromoError(null);
      if (opts?.showSuccessMsg) setPromoMsg(null);
      try {
        const res = await fetch("/api/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shippingZoneId: zId,
            couponCode: couponToTry || undefined,
            giftCardCode: giftToTry || undefined,
            loyaltyPointsToRedeem: ptsToTry || undefined,
            customerEmail: customerEmail || undefined,
          }),
        });
        const data = await res.json();
        if (seq !== quoteSeqRef.current) return;
        if (!res.ok) {
          setPromoError(data.error || "Could not apply code.");
          return;
        }
        const appliedKey = JSON.stringify({
          bagSignature,
          zoneId: zId,
          coupon: data.couponCodeApplied ?? "",
          giftCard: data.giftCardCodeApplied ?? "",
          loyaltyPts: data.loyaltyPointsApplied ?? ptsToTry,
          email: customerEmail.trim().toLowerCase(),
        });
        setQuoteState({ key: appliedKey || targetKey, totals: data.totals });
        setAppliedCoupon(data.couponCodeApplied);
        setAppliedGiftCard(data.giftCardCodeApplied);
        if (opts?.showSuccessMsg) {
          setPromoMsg("Authoritative checkout quote updated.");
        }
      } finally {
        if (seq === quoteSeqRef.current) {
          setQuoting(false);
        }
      }
    },
    [
      selectedZone?.id,
      cart,
      bagSignature,
      appliedCoupon,
      appliedGiftCard,
      loyaltyPointsInput,
      customerEmail,
    ],
  );

  // Task 2.5: Automatically refresh quote whenever bag, zone, or applied codes change
  React.useEffect(() => {
    if (!selectedZone?.id || !cart || cart.items.length === 0) return;
    if (quoteState?.key === currentQuoteKey) return;
    const timer = window.setTimeout(() => {
      void requestAuthoritativeQuote();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedZone?.id, cart, currentQuoteKey, quoteState?.key, requestAuthoritativeQuote]);

  const fallbackPreviewTotals = React.useMemo(() => {
    if (!cart || cart.items.length === 0 || !selectedZone) return null;
    try {
      return calculateAuthoritativeTotals({
        lines: cart.items.map((i) => ({
          variantId: i.variantId,
          unitPriceMinor: i.unitPriceMinor,
          quantity: i.quantity,
        })),
        shippingZone: selectedZone,
        tax,
      });
    } catch {
      return null;
    }
  }, [cart, selectedZone, tax]);

  const quoteIsFresh = quoteState !== null && quoteState.key === currentQuoteKey;
  const activeTotals = quoteIsFresh ? quoteState.totals : fallbackPreviewTotals;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedZone || !selectedPayment || !activeTotals || !quoteIsFresh) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          shippingZoneId: selectedZone.id,
          paymentMethodCode: selectedPayment.code,
          paymentReference: paymentReference.trim() || undefined,
          couponCode: appliedCoupon || couponInput.trim() || undefined,
          giftCardCode: appliedGiftCard || giftCardInput.trim() || undefined,
          loyaltyPointsToRedeem: loyaltyPointsInput > 0 ? loyaltyPointsInput : undefined,
          customerNote: customerNote.trim() || undefined,
          idempotencyKey: idempotencyKeyRef.current,
          expectedTotalMinor: activeTotals.totalMinor,
          acceptTerms,
          shippingAddress: {
            recipientName: customerName,
            phone: customerPhone,
            division,
            district,
            area,
            streetAddress,
            postalCode: postalCode.trim() || undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.totals) {
          setQuoteState({ key: currentQuoteKey, totals: data.totals as AuthoritativeTotals });
          idempotencyKeyRef.current = `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        }
        setError(data.error || "Could not place order.");
        return;
      }
      setReceipt(data.order);
      await refreshCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while submitting order.");
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-border bg-background p-6 sm:p-10">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                <CheckCircle2 className="size-4" />
                <span>Order confirmed</span>
              </div>
              <h1 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
                {receipt.orderNumber}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Thank you, {receipt.customerName}. Your order has been recorded with authoritative
                pricing and reserved inventory.
              </p>
              {receipt.loyaltyPointsPending && receipt.loyaltyPointsPending > 0 && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
                  <Sparkles className="size-3.5" />
                  You will get {receipt.loyaltyPointsPending} points after delivery.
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

          <div className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Order status</p>
              <p className="mt-1 font-medium capitalize">{receipt.status.replace(/_/g, " ")}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Payment</p>
              <p className="mt-1 font-medium">
                {receipt.paymentMethodName} ({receipt.paymentStatus.replace(/_/g, " ")})
              </p>
              {receipt.paymentReference && (
                <p className="text-xs text-muted-foreground">Ref: {receipt.paymentReference}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Delivery</p>
              <p className="mt-1 font-medium">{receipt.shippingMethodName}</p>
            </div>
          </div>

          <div className="mt-6 border-t border-border/70 pt-6">
            <h2 className="text-sm font-medium text-foreground">Purchased items</h2>
            <ul className="mt-3 divide-y divide-border/60">
              {receipt.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-foreground">{item.productNameSnapshot}</p>
                    <p className="text-xs text-muted-foreground">
                      Size {item.sizeSnapshot} · SKU {item.skuSnapshot} × {item.quantity}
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
                <dd className="tabular-nums">{formatMoneyMinor(receipt.subtotalMinor)}</dd>
              </div>
              {receipt.discountMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    Coupon{receipt.couponCode ? ` (${receipt.couponCode})` : ""}
                  </dt>
                  <dd className="tabular-nums">-{formatMoneyMinor(receipt.discountMinor)}</dd>
                </div>
              )}
              {receipt.loyaltyDiscountMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Loyalty credit</dt>
                  <dd className="tabular-nums">-{formatMoneyMinor(receipt.loyaltyDiscountMinor)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd className="tabular-nums">
                  {receipt.shippingMinor === 0 ? "Free" : formatMoneyMinor(receipt.shippingMinor)}
                </dd>
              </div>
              {receipt.taxMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Tax</dt>
                  <dd className="tabular-nums">{formatMoneyMinor(receipt.taxMinor)}</dd>
                </div>
              )}
              {receipt.giftCardMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    Gift Card{receipt.giftCardCode ? ` (${receipt.giftCardCode})` : ""}
                  </dt>
                  <dd className="tabular-nums">-{formatMoneyMinor(receipt.giftCardMinor)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
                <dt>Balance Due</dt>
                <dd className="tabular-nums">{formatMoneyMinor(receipt.totalMinor)}</dd>
              </div>
            </dl>
          </div>

          <div className="mt-8 flex flex-wrap gap-3 print:hidden">
            <Link
              href={`/orders/track?order=${encodeURIComponent(receipt.orderNumber)}`}
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
            >
              Track this order
            </Link>
            <Link
              href="/"
              className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
            >
              Back to the rail
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadingConfig || !cart) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-muted-foreground">
        Loading checkout…
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-2xl font-medium tracking-tight">Your bag is empty</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Add pieces from the DRIP 4 rail or catalog before checking out.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
          >
            Explore the rail
          </Link>
          <Link
            href="/shop"
            className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Browse catalog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border/70 pb-5">
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Checkout</h1>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          {reservedUntil && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-foreground">
              <Clock className="size-3.5" />
              Items held until {new Date(reservedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5" />
            Authoritative server pricing
          </span>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-start"
      >
        <div className="space-y-8">
          {/* Contact */}
          <section className="space-y-4">
            <h2 className="text-base font-medium tracking-tight">Contact details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">
                Full name
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerNameInput(e.target.value)}
                  placeholder="e.g. Arafat Rahman"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Email address
                <input
                  required
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Phone number (Bangladesh)
                <input
                  required
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
            </div>
          </section>

          {/* Delivery Address */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <h2 className="text-base font-medium tracking-tight">Delivery address</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Division
                <select
                  value={division}
                  onChange={(e) => {
                    setDivision(e.target.value);
                    const nextZone =
                      e.target.value !== "Dhaka"
                        ? zones.find((z) => z.code === "outside_dhaka")
                        : zones.find((z) => z.code === "dhaka_metro");
                    if (nextZone) {
                      setShippingZoneId(nextZone.id);
                      void requestAuthoritativeQuote({ zoneId: nextZone.id });
                    }
                  }}
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                >
                  {BD_DIVISIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                District / City
                <input
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="e.g. Dhaka"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Area / Thana
                <input
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Dhanmondi, Banani, Uttara"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Postal code (optional)
                <input
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="1209"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">
                House, Road, Flat / Street address
                <input
                  required
                  value={streetAddress}
                  onChange={(e) => setStreetAddress(e.target.value)}
                  placeholder="House 12, Road 9/A, Flat 4B"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
            </div>
          </section>

          {/* Shipping Zone */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <h2 className="text-base font-medium tracking-tight">Shipping method</h2>
            <div className="space-y-2.5">
              {zones.map((zone) => {
                const isSelected = selectedZone?.id === zone.id;
                const qualifiesFree =
                  zone.methodType !== "local_pickup" &&
                  zone.freeShippingThresholdMinor !== null &&
                  cart.subtotalMinor >= zone.freeShippingThresholdMinor;
                return (
                  <label
                    key={zone.id}
                    className={`flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? "border-foreground bg-muted/40"
                        : "border-border hover:border-foreground/40"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="shippingZone"
                        checked={isSelected}
                        onChange={() => {
                          setShippingZoneId(zone.id);
                          void requestAuthoritativeQuote({ zoneId: zone.id });
                        }}
                        className="mt-1 accent-foreground"
                      />
                      <div>
                        <p className="text-sm font-medium text-foreground">{zone.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          <Truck className="mr-1 inline size-3" />
                          {zone.estimatedDays}
                          {zone.freeShippingThresholdMinor !== null && (
                            <> · Free over {formatMoneyMinor(zone.freeShippingThresholdMinor)}</>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-medium tabular-nums text-foreground">
                      {zone.methodType === "local_pickup" || qualifiesFree
                        ? "Free"
                        : formatMoneyMinor(zone.rateMinor)}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Payment Method */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <h2 className="text-base font-medium tracking-tight">Payment method</h2>
            <div className="space-y-2.5">
              {payments.map((pm) => {
                const isSelected = selectedPayment?.code === pm.code;
                return (
                  <div
                    key={pm.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? "border-foreground bg-muted/40"
                        : "border-border hover:border-foreground/40"
                    }`}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={isSelected}
                        onChange={() => setPaymentMethodCode(pm.code)}
                        className="mt-1 accent-foreground"
                      />
                      <div>
                        <p className="text-sm font-medium text-foreground">{pm.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{pm.description}</p>
                      </div>
                    </label>

                    {isSelected &&
                      (pm.instructions || pm.accountDetails || pm.requiresReference) && (
                        <div className="mt-3 space-y-2 border-t border-border/70 pt-3 pl-6 text-xs">
                          {pm.accountDetails && (
                            <p className="font-medium text-foreground">{pm.accountDetails}</p>
                          )}
                          {pm.instructions && (
                            <p className="text-muted-foreground">{pm.instructions}</p>
                          )}
                          {pm.requiresReference && (
                            <label className="block pt-1">
                              <span className="font-medium text-foreground">
                                Transaction ID / Reference
                              </span>
                              <input
                                required
                                value={paymentReference}
                                onChange={(e) => setPaymentReference(e.target.value)}
                                placeholder="Enter bKash/Nagad TrxID or bank ref"
                                className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-foreground focus:outline-none"
                              />
                            </label>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Optional note & Terms */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Order note (optional)
              <textarea
                rows={2}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Delivery instructions or call-before-arrival note…"
                className="rounded-xl border border-border bg-background p-3 text-sm text-foreground focus:border-foreground focus:outline-none"
              />
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 accent-foreground"
              />
              <span>
                I confirm my delivery details and agree to DRIP 4{" "}
                <Link href="/pages/terms" className="underline">
                  terms
                </Link>{" "}
                and{" "}
                <Link href="/pages/shipping-returns" className="underline">
                  return policies
                </Link>
                .
              </span>
            </label>
          </section>
        </div>

        {/* Sticky Order Summary with Coupons, Gift Cards & Loyalty */}
        <aside className="rounded-2xl border border-border bg-muted/20 p-6 lg:sticky lg:top-24">
          <h2 className="text-base font-medium tracking-tight">Order Summary</h2>

          <ul className="mt-4 divide-y divide-border/70">
            {cart.items.map((item) => (
              <li key={item.itemId} className="flex items-center gap-3 py-3">
                <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-muted/60 p-1">
                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-full w-auto object-contain"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Size {item.size} × {item.quantity}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums">
                  {formatMoneyMinor(item.lineTotalMinor)}
                </span>
              </li>
            ))}
          </ul>

          {/* Coupon, Gift Card & Loyalty Controls */}
          <div className="mt-4 space-y-2.5 border-t border-border/70 pt-4">
            {featureFlags.coupons_enabled !== false && (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Promo / coupon code"
                    className="h-9 w-full rounded-full border border-border bg-background pl-8 pr-3 text-xs uppercase text-foreground focus:border-foreground focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={quoting || !couponInput.trim()}
                  onClick={() =>
                    void requestAuthoritativeQuote({
                      coupon: couponInput.trim(),
                      showSuccessMsg: true,
                    })
                  }
                  className="h-9 rounded-full border border-border px-3.5 text-xs font-medium hover:bg-muted disabled:opacity-45"
                >
                  Apply
                </button>
              </div>
            )}

            {featureFlags.gift_cards_enabled !== false && (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Gift className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={giftCardInput}
                    onChange={(e) => setGiftCardInput(e.target.value)}
                    placeholder="Gift card code (D4GC-…)"
                    className="h-9 w-full rounded-full border border-border bg-background pl-8 pr-3 text-xs uppercase text-foreground focus:border-foreground focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={quoting || !giftCardInput.trim()}
                  onClick={() =>
                    void requestAuthoritativeQuote({
                      giftCard: giftCardInput.trim(),
                      showSuccessMsg: true,
                    })
                  }
                  className="h-9 rounded-full border border-border px-3.5 text-xs font-medium hover:bg-muted disabled:opacity-45"
                >
                  Redeem
                </button>
              </div>
            )}

            {loyalty && loyalty.enabled && loyalty.balance > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Sparkles className="size-3.5 text-foreground" />
                  Use points ({loyalty.balance} avail.)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={loyalty.balance}
                    value={loyaltyPointsInput}
                    onChange={(e) =>
                      setLoyaltyPointsInput(
                        Math.max(0, Math.min(loyalty.balance, Number(e.target.value) || 0)),
                      )
                    }
                    className="h-7 w-16 rounded-lg border border-border bg-background px-2 text-right text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={quoting}
                    onClick={() =>
                      void requestAuthoritativeQuote({
                        loyaltyPts: loyaltyPointsInput,
                        showSuccessMsg: true,
                      })
                    }
                    className="rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}

            {promoError && <p className="text-xs text-destructive">{promoError}</p>}
            {promoMsg && !promoError && <p className="text-xs text-foreground">{promoMsg}</p>}
          </div>

          {activeTotals && (
            <dl className="mt-5 space-y-2 border-t border-border/70 pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoneyMinor(activeTotals.subtotalMinor)}</dd>
              </div>
              {activeTotals.discountMinor > 0 && (
                <div className="flex justify-between text-foreground">
                  <dt className="text-muted-foreground">
                    Coupon ({activeTotals.couponCodeApplied})
                  </dt>
                  <dd className="tabular-nums">-{formatMoneyMinor(activeTotals.discountMinor)}</dd>
                </div>
              )}
              {activeTotals.loyaltyDiscountMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Loyalty points</dt>
                  <dd className="tabular-nums">
                    -{formatMoneyMinor(activeTotals.loyaltyDiscountMinor)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping ({selectedZone?.name})</dt>
                <dd className="tabular-nums">
                  {activeTotals.shippingMinor === 0
                    ? "Free"
                    : formatMoneyMinor(activeTotals.shippingMinor)}
                </dd>
              </div>
              {tax.enabled && tax.rateBps > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    {tax.label} ({(tax.rateBps / 100).toFixed(1)}%{" "}
                    {tax.mode === "inclusive" ? "incl." : "excl."})
                  </dt>
                  <dd className="tabular-nums">{formatMoneyMinor(activeTotals.taxMinor)}</dd>
                </div>
              )}
              {activeTotals.giftCardMinor > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Gift card ({appliedGiftCard})</dt>
                  <dd className="tabular-nums">-{formatMoneyMinor(activeTotals.giftCardMinor)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
                <dt>Total Due</dt>
                <dd className="tabular-nums">{formatMoneyMinor(activeTotals.totalMinor)}</dd>
              </div>
            </dl>
          )}

          {error && (
            <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || quoting || !quoteIsFresh || !acceptTerms}
            className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-background shadow-sm transition-opacity hover:opacity-92 disabled:opacity-45"
          >
            {submitting
              ? "Placing order…"
              : quoting || !quoteIsFresh
                ? "Updating total…"
                : `Place Order · ${activeTotals ? formatMoneyMinor(activeTotals.totalMinor) : ""}`}
          </button>
        </aside>
      </form>
    </div>
  );
}
