"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Clock, Copy, Gift, Lock, MessageCircle, Sparkles, Tag, Truck } from "lucide-react";
import { useStore } from "@/components/store-shell";
import {
  BD_DISTRICTS,
  findDistrict,
  getAreasForDistrict,
  resolveShippingZoneCodeForAddress,
} from "@/lib/domain/bangladesh-locations";
import { formatMoneyMinor } from "@/lib/domain/money";
import {
  extractMerchantNumber,
  paymentActionLabelForType,
} from "@/lib/domain/payments-config";
import { isValidBangladeshPhone } from "@/lib/domain/phone";
import {
  calculateAuthoritativeTotals,
  type AuthoritativeTotals,
  type ShippingZoneConfig,
  type TaxConfigInput,
} from "@/lib/domain/pricing";

interface PaymentMethodRow {
  id: string;
  code: string;
  name: string;
  description: string;
  instructions: string | null;
  accountDetails: string | null;
  accountType?: string | null;
  requiresReference: boolean;
}

interface CheckoutShippingZone extends ShippingZoneConfig {
  instructions?: string | null;
}

export function CheckoutClient() {
  const router = useRouter();
  const { cart, refreshCart, auth } = useStore();
  const [zones, setZones] = React.useState<CheckoutShippingZone[]>([]);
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

  // Task 3.2: Separate Home Delivery vs Studio Pickup + Searchable District & Area
  const [deliveryMode, setDeliveryMode] = React.useState<"delivery" | "pickup">("delivery");
  const [districtSearch, setDistrictSearch] = React.useState("");
  const [districtId, setDistrictId] = React.useState(BD_DISTRICTS[0]?.id ?? "47");
  const [areaSearch, setAreaSearch] = React.useState("");
  const [area, setArea] = React.useState("Dhanmondi");
  const [streetAddress, setStreetAddress] = React.useState("");
  const [postalCode, setPostalCode] = React.useState("");

  const [paymentMethodCode, setPaymentMethodCode] = React.useState("cod");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [paymentSenderLast4, setPaymentSenderLast4] = React.useState("");
  const [copiedNumber, setCopiedNumber] = React.useState(false);
  const [customerNote, setCustomerNote] = React.useState("");
  const [whatsappNumber, setWhatsappNumber] = React.useState("");
  const [savedAddresses, setSavedAddresses] = React.useState<
    {
      id: string;
      label: string;
      recipientName: string;
      phone: string;
      division: string;
      district: string;
      area: string;
      streetAddress: string;
      postalCode: string | null;
      isDefault: boolean;
    }[]
  >([]);

  // Promotions & quote state
  const [couponInput, setCouponInput] = React.useState("");
  const [appliedCoupon, setAppliedCoupon] = React.useState<string | null>(null);
  const [giftCardInput, setGiftCardInput] = React.useState("");
  const [appliedGiftCard, setAppliedGiftCard] = React.useState<string | null>(null);
  const [loyaltyPointsInput, setLoyaltyPointsInput] = React.useState(0);
  const [quoteState, setQuoteState] = React.useState<{
    key: string;
    totals: AuthoritativeTotals;
    zoneName?: string;
    zoneEstimatedDays?: string;
  } | null>(null);
  const [promoMsg, setPromoMsg] = React.useState<string | null>(null);
  const [promoError, setPromoError] = React.useState<string | null>(null);
  const [quoting, setQuoting] = React.useState(false);
  // The choice whose price check a limit refused, and what to tell the shopper.
  const [quoteRefusal, setQuoteRefusal] = React.useState<{ key: string; text: string } | null>(
    null,
  );
  const quoteSeqRef = React.useRef(0);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string>("");

  const selectedDistrict =
    BD_DISTRICTS.find((d) => d.id === districtId) ?? BD_DISTRICTS[0];
  const division = selectedDistrict?.divisionName ?? "Dhaka";
  const district = selectedDistrict?.name ?? "Dhaka";

  const filteredDistricts = React.useMemo(() => {
    const q = districtSearch.trim().toLowerCase();
    if (!q) return BD_DISTRICTS;
    return BD_DISTRICTS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.bnName.includes(q) ||
        d.divisionName.toLowerCase().includes(q),
    );
  }, [districtSearch]);

  const districtAreas = React.useMemo(
    () => getAreasForDistrict(districtId),
    [districtId],
  );

  const filteredAreas = React.useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return districtAreas;
    return districtAreas.filter(
      (a) => a.name.toLowerCase().includes(q) || a.bnName.includes(q),
    );
  }, [districtAreas, areaSearch]);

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
        if (data.whatsappNumber) setWhatsappNumber(String(data.whatsappNumber));
        if (p[0]) setPaymentMethodCode(p[0].code);
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });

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

  // Layout 6: Restore saved checkout draft across page refresh
  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.sessionStorage.getItem("drip4_checkout_draft");
        if (!raw) return;
        const draft = JSON.parse(raw) as Record<string, string>;
        if (draft.customerName) setCustomerNameInput(draft.customerName);
        if (draft.customerEmail) setCustomerEmailInput(draft.customerEmail);
        if (draft.customerPhone) setCustomerPhone(draft.customerPhone);
        if (draft.districtId) setDistrictId(draft.districtId);
        if (draft.area) setArea(draft.area);
        if (draft.streetAddress) setStreetAddress(draft.streetAddress);
        if (draft.postalCode) setPostalCode(draft.postalCode);
        if (draft.customerNote) setCustomerNote(draft.customerNote);
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    try {
      window.sessionStorage.setItem(
        "drip4_checkout_draft",
        JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          districtId,
          area,
          streetAddress,
          postalCode,
          customerNote,
        }),
      );
    } catch {
      // ignore storage errors
    }
  }, [
    customerName,
    customerEmail,
    customerPhone,
    districtId,
    area,
    streetAddress,
    postalCode,
    customerNote,
  ]);

  // Layout 6: Offer signed-in buyers their saved addresses
  React.useEffect(() => {
    if (!auth.user) return;
    let active = true;
    fetch("/api/account/addresses", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.addresses)) {
          setSavedAddresses(data.addresses);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.user]);

  const visibleSavedAddresses = auth.user ? savedAddresses : [];

  const applySavedAddress = (addr: (typeof savedAddresses)[number]) => {
    setDeliveryMode("delivery");
    setCustomerNameInput(addr.recipientName);
    setCustomerPhone(addr.phone);
    const matchedDist = findDistrict(addr.district);
    if (matchedDist) setDistrictId(matchedDist.id);
    setArea(addr.area);
    setStreetAddress(addr.streetAddress);
    setPostalCode(addr.postalCode ?? "");
  };

  const derivedZoneCode = React.useMemo(
    () =>
      resolveShippingZoneCodeForAddress({
        district,
        area,
        deliveryMode,
      }),
    [district, area, deliveryMode],
  );

  const selectedZone =
    zones.find((z) => z.code === derivedZoneCode) ?? zones[0];
  const pickupZone = zones.find((z) => z.code === "store_pickup");
  const selectedPayment =
    payments.find((p) => p.code === paymentMethodCode) ?? payments[0];
  const emailRequired = selectedPayment?.code === "sslcommerz";
  const phoneValid = customerPhone.trim() === "" || isValidBangladeshPhone(customerPhone);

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
        deliveryMode,
        district,
        area,
        coupon: appliedCoupon ?? "",
        giftCard: appliedGiftCard ?? "",
        loyaltyPts: loyaltyPointsInput,
        // Only a coupon needs the email. Without one, typing it must not ask for a price at every letter.
        email: appliedCoupon ? customerEmail.trim().toLowerCase() : "",
      }),
    [
      bagSignature,
      deliveryMode,
      district,
      area,
      appliedCoupon,
      appliedGiftCard,
      loyaltyPointsInput,
      customerEmail,
    ],
  );

  const requestAuthoritativeQuote = React.useCallback(
    async (opts?: {
      mode?: "delivery" | "pickup";
      nextDistrict?: string;
      nextArea?: string;
      coupon?: string | null;
      giftCard?: string | null;
      loyaltyPts?: number;
      showSuccessMsg?: boolean;
    }) => {
      if (!cart || cart.items.length === 0) return;
      const modeToUse = opts?.mode ?? deliveryMode;
      const distToUse = opts?.nextDistrict ?? district;
      const areaToUse = opts?.nextArea ?? area;
      const couponToTry = opts?.coupon !== undefined ? opts.coupon : appliedCoupon;
      const giftToTry = opts?.giftCard !== undefined ? opts.giftCard : appliedGiftCard;
      const ptsToTry = opts?.loyaltyPts !== undefined ? opts.loyaltyPts : loyaltyPointsInput;
      const targetKey = JSON.stringify({
        bagSignature,
        deliveryMode: modeToUse,
        district: distToUse,
        area: areaToUse,
        coupon: couponToTry ?? "",
        giftCard: giftToTry ?? "",
        loyaltyPts: ptsToTry,
        email: couponToTry ? customerEmail.trim().toLowerCase() : "",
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
            shippingZoneId: selectedZone?.id,
            deliveryMode: modeToUse,
            shippingAddress: { district: distToUse, area: areaToUse },
            couponCode: couponToTry || undefined,
            giftCardCode: giftToTry || undefined,
            loyaltyPointsToRedeem: ptsToTry || undefined,
            customerEmail: customerEmail.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (seq !== quoteSeqRef.current) return;
        if (res.status === 429 && !opts) {
          setQuoteRefusal({ key: targetKey, text: data.error });
          return;
        }
        if (!res.ok) {
          if (!opts) setQuoteRefusal(null);
          setPromoError(data.error || "Could not update quote.");
          return;
        }
        setQuoteRefusal(null);
        const appliedKey = JSON.stringify({
          bagSignature,
          deliveryMode: modeToUse,
          district: distToUse,
          area: areaToUse,
          coupon: data.couponCodeApplied ?? "",
          giftCard: data.giftCardCodeApplied ?? "",
          loyaltyPts: data.loyaltyPointsApplied ?? ptsToTry,
          email: data.couponCodeApplied ? customerEmail.trim().toLowerCase() : "",
        });
        setQuoteState({
          key: appliedKey || targetKey,
          totals: data.totals,
          zoneName: data.resolvedShippingZone?.name,
          zoneEstimatedDays: data.resolvedShippingZone?.estimatedDays,
        });
        setAppliedCoupon(data.couponCodeApplied);
        setAppliedGiftCard(data.giftCardCodeApplied);
        if (opts?.showSuccessMsg) {
          setPromoMsg("Total updated.");
        }
      } finally {
        if (seq === quoteSeqRef.current) {
          setQuoting(false);
        }
      }
    },
    [
      cart,
      deliveryMode,
      district,
      area,
      selectedZone?.id,
      bagSignature,
      appliedCoupon,
      appliedGiftCard,
      loyaltyPointsInput,
      customerEmail,
    ],
  );

  const isQuoteRefused = quoteRefusal?.key === currentQuoteKey;
  React.useEffect(() => {
    if (!cart || cart.items.length === 0 || zones.length === 0) return;
    if (quoteState?.key === currentQuoteKey || isQuoteRefused) return;
    const timer = window.setTimeout(() => {
      void requestAuthoritativeQuote();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [
    cart,
    zones.length,
    currentQuoteKey,
    quoteState?.key,
    isQuoteRefused,
    requestAuthoritativeQuote,
  ]);

  // A refused check asks again by itself, or the order button would wait for ever.
  // Not while a button's own request is on its way: that answer would get lost.
  const askAgain = React.useEffectEvent(() => void requestAuthoritativeQuote());
  React.useEffect(() => {
    if (!isQuoteRefused || quoting) return;
    const timer = window.setTimeout(() => askAgain(), 10_000);
    return () => window.clearTimeout(timer);
  }, [isQuoteRefused, quoting]);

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

  const quoteError = promoError ?? (isQuoteRefused ? quoteRefusal.text : null);
  const quoteIsFresh = quoteState !== null && quoteState.key === currentQuoteKey;
  const activeTotals = quoteIsFresh ? quoteState.totals : fallbackPreviewTotals;

  const handleDistrictChange = (nextId: string) => {
    setDistrictId(nextId);
    setAreaSearch("");
    const nextAreas = getAreasForDistrict(nextId);
    const defaultArea = nextAreas[0]?.name ?? "";
    setArea(defaultArea);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedPayment || !activeTotals || !quoteIsFresh) return;
    if (!isValidBangladeshPhone(customerPhone)) {
      setError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const effectiveAddress =
        deliveryMode === "pickup"
          ? {
              recipientName: customerName,
              phone: customerPhone,
              division: "Dhaka",
              district: "Dhaka",
              area: "Dhanmondi",
              streetAddress: "DRIP 4 Studio Pickup",
            }
          : {
              recipientName: customerName,
              phone: customerPhone,
              division,
              district,
              area,
              streetAddress,
              postalCode: postalCode.trim() || undefined,
            };

      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerEmail: customerEmail.trim(),
          customerPhone,
          shippingZoneId: selectedZone?.id,
          deliveryMode,
          paymentMethodCode: selectedPayment.code,
          paymentReference: paymentReference.trim() || undefined,
          paymentSenderLast4: paymentSenderLast4.trim() || undefined,
          couponCode: appliedCoupon || couponInput.trim() || undefined,
          giftCardCode: appliedGiftCard || giftCardInput.trim() || undefined,
          loyaltyPointsToRedeem: loyaltyPointsInput > 0 ? loyaltyPointsInput : undefined,
          customerNote: customerNote.trim() || undefined,
          idempotencyKey: idempotencyKeyRef.current,
          expectedTotalMinor: activeTotals.totalMinor,
          shippingAddress: effectiveAddress,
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
      await refreshCart();
      try {
        window.sessionStorage.removeItem("drip4_checkout_draft");
      } catch {
        // ignore
      }
      if (data.redirectUrl) {
        window.location.href = data.redirectUrl as string;
        return;
      }
      if (data.order?.orderNumber && data.accessKey) {
        router.push(
          `/orders/${encodeURIComponent(data.order.orderNumber)}?key=${encodeURIComponent(data.accessKey)}`,
        );
        return;
      }
      router.push(
        `/orders/track?order=${encodeURIComponent(data.order?.orderNumber ?? "")}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while submitting order.");
    } finally {
      setSubmitting(false);
    }
  };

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
              Items held until{" "}
              {new Date(reservedUntil).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5" />
            Secure checkout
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
                  autoComplete="name"
                  value={customerName}
                  onChange={(e) => setCustomerNameInput(e.target.value)}
                  placeholder="e.g. Arafat Rahman"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Phone number (Bangladesh)
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className={`h-11 rounded-xl border bg-background px-3.5 text-sm text-foreground focus:outline-none ${
                    phoneValid
                      ? "border-border focus:border-foreground"
                      : "border-destructive focus:border-destructive"
                  }`}
                />
                {!phoneValid && (
                  <span role="alert" className="text-[11px] font-normal text-destructive">
                    Enter an 11-digit Bangladesh mobile number (e.g. 01712345678).
                  </span>
                )}
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                <span>
                  Email address{" "}
                  <span className="font-normal text-muted-foreground">
                    {emailRequired ? "(required for SSLCommerz)" : "(optional)"}
                  </span>
                </span>
                <input
                  required={emailRequired}
                  type="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmailInput(e.target.value)}
                  placeholder="Optional — we also send SMS updates"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                />
              </label>
            </div>
          </section>

          {/* Delivery Mode & Address (Task 3.2 & Layout 6) */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <h2 className="text-base font-medium tracking-tight">Delivery</h2>

            {visibleSavedAddresses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Use a saved address</p>
                <div className="flex flex-wrap gap-2">
                  {visibleSavedAddresses.map((addr) => (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => applySavedAddress(addr)}
                      className="rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-left text-xs transition-colors hover:border-foreground"
                    >
                      <span className="block font-medium text-foreground">
                        {addr.label} · {addr.area}, {addr.district}
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        {addr.streetAddress}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                  deliveryMode === "delivery"
                    ? "border-foreground bg-muted/40"
                    : "border-border hover:border-foreground/40"
                }`}
              >
                <span className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="deliveryMode"
                    checked={deliveryMode === "delivery"}
                    onChange={() => setDeliveryMode("delivery")}
                    className="mt-1 accent-foreground"
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      Home delivery
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {selectedZone && deliveryMode === "delivery"
                        ? `${selectedZone.name} · ${selectedZone.estimatedDays}`
                        : "Across all 64 districts in Bangladesh"}
                    </span>
                  </span>
                </span>
              </label>

              {pickupZone && (
                <label
                  className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                    deliveryMode === "pickup"
                      ? "border-foreground bg-muted/40"
                      : "border-border hover:border-foreground/40"
                  }`}
                >
                  <span className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="deliveryMode"
                      checked={deliveryMode === "pickup"}
                      onChange={() => setDeliveryMode("pickup")}
                      className="mt-1 accent-foreground"
                    />
                    <span>
                      <span className="block text-sm font-medium text-foreground">
                        {pickupZone.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {pickupZone.estimatedDays} · Free
                      </span>
                    </span>
                  </span>
                  <span className="text-xs font-medium text-foreground">Free</span>
                </label>
              )}
            </div>

            {deliveryMode === "delivery" ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Searchable District Picker */}
                  <div className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                    <span>District (English or বাংলা)</span>
                    <input
                      type="search"
                      aria-label="Search district"
                      value={districtSearch}
                      onChange={(e) => setDistrictSearch(e.target.value)}
                      placeholder="Filter districts (e.g. Dhaka, Chattogram, ঢাকা)…"
                      className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:border-foreground focus:outline-none"
                    />
                    <select
                      aria-label="District"
                      value={districtId}
                      onChange={(e) => handleDistrictChange(e.target.value)}
                      className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-foreground focus:outline-none"
                    >
                      {filteredDistricts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.bnName}) — {d.divisionName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Searchable Area / Thana Picker */}
                  <div className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                    <span>Area / Thana (English or বাংলা)</span>
                    <input
                      type="search"
                      aria-label="Search area"
                      value={areaSearch}
                      onChange={(e) => setAreaSearch(e.target.value)}
                      placeholder="Filter areas (e.g. Dhanmondi, Banani, Savar)…"
                      className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:border-foreground focus:outline-none"
                    />
                    <select
                      aria-label="Area / Thana"
                      required
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:border-foreground focus:outline-none"
                    >
                      {filteredAreas.map((opt) => (
                        <option key={opt.id} value={opt.name}>
                          {opt.name} ({opt.bnName})
                          {district === "Dhaka"
                            ? opt.zoneCode === "dhaka_metro"
                              ? " · Inside Dhaka"
                              : " · Outside Dhaka"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>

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

                  <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                    Postal code (optional)
                    <input
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="1209"
                      className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus:border-foreground focus:outline-none"
                    />
                  </label>
                </div>

                {/* Live Server-Computed Delivery Fee Preview */}
                {selectedZone && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/30 px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-2 text-foreground">
                      <Truck className="size-3.5" />
                      <strong>{quoteState?.zoneName ?? selectedZone.name}</strong>
                      <span className="text-muted-foreground">
                        · {quoteState?.zoneEstimatedDays ?? selectedZone.estimatedDays}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {activeTotals?.shippingMinor === 0
                        ? "Free delivery"
                        : formatMoneyMinor(
                            activeTotals?.shippingMinor ?? selectedZone.rateMinor,
                          )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border/80 bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                {pickupZone?.instructions ||
                  "We will send an SMS when your order is ready for pickup at our Sylhet studio."}
              </div>
            )}
          </section>

          {/* Payment Method (Task 3.4) */}
          <section className="space-y-4 border-t border-border/70 pt-8">
            <h2 className="text-base font-medium tracking-tight">Payment method</h2>
            <div className="space-y-2.5">
              {payments.map((pm) => {
                const isSelected = selectedPayment?.code === pm.code;
                const isManualMfs =
                  pm.code === "manual_bkash" || pm.code === "manual_nagad";
                const merchantNum = extractMerchantNumber(pm.accountDetails);
                const actionLabel = paymentActionLabelForType(pm.accountType);
                const providerTitle = pm.code === "manual_bkash" ? "bKash" : "Nagad";
                const dueFormatted = activeTotals
                  ? formatMoneyMinor(activeTotals.totalMinor)
                  : "";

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

                    {isSelected && isManualMfs && merchantNum && (
                      <div className="mt-3 space-y-3 border-t border-border/70 pt-3 pl-6 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                          <div>
                            <p className="text-[11px] text-muted-foreground">
                              {providerTitle} {actionLabel} number
                            </p>
                            <p className="font-mono text-sm font-semibold text-foreground">
                              {merchantNum}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(merchantNum);
                              setCopiedNumber(true);
                              window.setTimeout(() => setCopiedNumber(false), 1800);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] font-medium hover:bg-muted"
                          >
                            {copiedNumber ? (
                              <>
                                <Check className="size-3" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" /> Copy number
                              </>
                            )}
                          </button>
                        </div>

                        <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                          <li>
                            Open the {providerTitle} app and choose{" "}
                            <strong className="text-foreground">{actionLabel}</strong>.
                          </li>
                          <li>
                            Enter <strong className="font-mono text-foreground">{merchantNum}</strong>{" "}
                            and the exact amount{" "}
                            <strong className="text-foreground">{dueFormatted}</strong>.
                          </li>
                          <li>
                            Use reference{" "}
                            <strong className="font-mono text-foreground">
                              {customerPhone.trim() || "DRIP4"}
                            </strong>{" "}
                            and complete the transfer.
                          </li>
                          <li>
                            Paste the Transaction ID (TrxID) and the last 4 digits of your sending
                            number below.
                          </li>
                        </ol>

                        <div className="grid gap-3 pt-1 sm:grid-cols-2">
                          <label className="block">
                            <span className="font-medium text-foreground">
                              Transaction ID (TrxID)
                            </span>
                            <input
                              required
                              value={paymentReference}
                              onChange={(e) => setPaymentReference(e.target.value)}
                              placeholder="e.g. BK9X71A2"
                              className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm uppercase text-foreground focus:border-foreground focus:outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="font-medium text-foreground">
                              Last 4 digits of sending number
                            </span>
                            <input
                              required
                              inputMode="numeric"
                              maxLength={4}
                              value={paymentSenderLast4}
                              onChange={(e) =>
                                setPaymentSenderLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                              }
                              placeholder="e.g. 5678"
                              className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground focus:border-foreground focus:outline-none"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {isSelected &&
                      !isManualMfs &&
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
                                placeholder="Enter bank transfer reference"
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

          {/* Optional note & Terms (Layout 6: no pre-ticked box) */}
          <section className="space-y-3 border-t border-border/70 pt-6">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Note for the rider (optional)
              <textarea
                rows={2}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Delivery instructions or call-before-arrival note…"
                className="rounded-xl border border-border bg-background p-3 text-sm text-foreground focus:border-foreground focus:outline-none"
              />
            </label>

            <p className="text-xs text-muted-foreground">
              By placing this order you agree to our{" "}
              <Link href="/pages/terms" className="text-foreground underline underline-offset-4">
                Terms
              </Link>{" "}
              and{" "}
              <Link
                href="/pages/shipping-returns"
                className="text-foreground underline underline-offset-4"
              >
                Returns policy
              </Link>
              .
            </p>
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

          {/* Coupon, Gift Card & Loyalty behind compact disclosure (Layout 6) */}
          <details className="mt-4 border-t border-border/70 pt-3">
            <summary className="cursor-pointer text-xs font-medium text-foreground underline underline-offset-4">
              Have a coupon, gift card, or points?
            </summary>
            <div className="mt-3 space-y-2.5">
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
            </div>
          </details>

          {/* Outside the closed part above, so a refused price check is always seen. */}
          {quoteError && (
            <p role="alert" className="mt-3 text-xs text-destructive">
              {quoteError}
            </p>
          )}
          {promoMsg && !quoteError && <p className="mt-3 text-xs text-foreground">{promoMsg}</p>}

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
                <dt className="text-muted-foreground">
                  Shipping ({quoteState?.zoneName ?? selectedZone?.name})
                </dt>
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
            disabled={submitting || quoting || !quoteIsFresh || !phoneValid}
            className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-background shadow-sm transition-opacity hover:opacity-92 disabled:opacity-45"
          >
            {submitting
              ? "Placing order…"
              : quoting || !quoteIsFresh
                ? "Updating total…"
                : `Place Order · ${activeTotals ? formatMoneyMinor(activeTotals.totalMinor) : ""}`}
          </button>

          {whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber.replace(/\D/g, "")}?text=${encodeURIComponent("Hi DRIP 4, I need help with checkout.")}`}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted"
            >
              <MessageCircle className="size-3.5" />
              Need help? Ask on WhatsApp
            </a>
          )}
        </aside>
      </form>
    </div>
  );
}
