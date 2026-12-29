"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Heart, KeyRound, LogOut, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { useStore } from "@/components/store-shell";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";

interface AccountOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  totalMinor: number;
  refundedMinor?: number;
  createdAt: string;
  items: { id: string; productNameSnapshot: string; sizeSnapshot: string; quantity: number }[];
}

interface ReturnRow {
  id: string;
  orderId: string;
  orderNumber: string;
  type: "return" | "exchange";
  status: string;
  reason: string;
  resolutionNote: string | null;
  refundAmountMinor: number;
  createdAt: string;
}

interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  division: string;
  district: string;
  area: string;
  streetAddress: string;
}

interface LoyaltyState {
  balance: number;
  pointValueMinor: number;
  enabled: boolean;
  history: {
    id: string;
    pointsDelta: number;
    balanceAfter: number;
    reason: string;
    createdAt: string;
  }[];
}

export function AccountClient({ initialResetToken = "" }: { initialResetToken?: string }) {
  const { auth, refreshAuth, refreshCart } = useStore();
  const [mode, setMode] = React.useState<"login" | "register" | "forgot" | "reset">(
    initialResetToken ? "reset" : "login",
  );
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [mfaPrompt, setMfaPrompt] = React.useState(false);
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [resetToken, setResetToken] = React.useState(initialResetToken);
  const [newPassword, setNewPassword] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Signed-in tabs
  const [tab, setTab] = React.useState<"orders" | "wishlist" | "loyalty" | "security">("orders");
  const [orders, setOrders] = React.useState<AccountOrder[]>([]);
  const [returns, setReturns] = React.useState<ReturnRow[]>([]);
  const [addresses, setAddresses] = React.useState<SavedAddress[]>([]);
  const [wishlistProducts, setWishlistProducts] = React.useState<HydratedProduct[]>([]);
  const [loyalty, setLoyalty] = React.useState<LoyaltyState | null>(null);

  // Return request form
  const [returnOrderId, setReturnOrderId] = React.useState<string | null>(null);
  const [returnType, setReturnType] = React.useState<"return" | "exchange">("exchange");
  const [returnReason, setReturnReason] = React.useState("");
  const [returnSelections, setReturnSelections] = React.useState<
    Record<string, { selected: boolean; quantity: number; exchangeSize: string }>
  >({});
  const [returnNotice, setReturnNotice] = React.useState<string | null>(null);

  // TOTP MFA state
  const [mfaEnabled, setMfaEnabled] = React.useState(false);
  const [mfaSecret, setMfaSecret] = React.useState<string | null>(null);
  const [mfaOtpUri, setMfaOtpUri] = React.useState<string | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = React.useState("");
  const [mfaNotice, setMfaNotice] = React.useState<string | null>(null);

  const loadAccountData = React.useCallback(async () => {
    const [oRes, aRes, rRes, wRes, lRes, mRes] = await Promise.all([
      fetch("/api/account/orders", { cache: "no-store" }),
      fetch("/api/account/addresses", { cache: "no-store" }),
      fetch("/api/account/returns", { cache: "no-store" }),
      fetch("/api/account/wishlist", { cache: "no-store" }),
      fetch("/api/account/loyalty", { cache: "no-store" }),
      fetch("/api/auth/mfa", { cache: "no-store" }),
    ]);
    if (oRes.ok) setOrders((await oRes.json()).orders ?? []);
    if (aRes.ok) setAddresses((await aRes.json()).addresses ?? []);
    if (rRes.ok) setReturns((await rRes.json()).returns ?? []);
    if (wRes.ok) setWishlistProducts((await wRes.json()).products ?? []);
    if (lRes.ok) setLoyalty(await lRes.json());
    if (mRes.ok) setMfaEnabled(Boolean((await mRes.json()).totpEnabled));
  }, []);

  React.useEffect(() => {
    if (!auth.user) return;
    let active = true;
    Promise.all([
      fetch("/api/account/orders", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/account/addresses", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/account/returns", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/account/wishlist", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/account/loyalty", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/auth/mfa", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([oData, aData, rData, wData, lData, mData]) => {
        if (!active) return;
        if (oData?.orders) setOrders(oData.orders);
        if (aData?.addresses) setAddresses(aData.addresses);
        if (rData?.returns) setReturns(rData.returns);
        if (wData?.products) setWishlistProducts(wData.products);
        if (lData) setLoyalty(lData);
        if (mData) setMfaEnabled(Boolean(mData.totpEnabled));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.user]);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Could not process request.");
          return;
        }
        setNotice(data.message);
        return;
      }

      if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Password reset failed.");
          return;
        }
        setNotice(data.message);
        setMode("login");
        setNewPassword("");
        return;
      }

      const url = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password, totpCode: totpCode.trim() || undefined }
          : { email, password, fullName, phone };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.mfaRequired) setMfaPrompt(true);
        setError(data.error || "Authentication failed.");
        return;
      }
      await refreshAuth();
      await refreshCart();
      setPassword("");
      setTotpCode("");
      setMfaPrompt(false);
    } catch {
      setError("Network error while signing in.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshAuth();
    await refreshCart();
    setOrders([]);
    setAddresses([]);
    setReturns([]);
    setWishlistProducts([]);
    setLoyalty(null);
  };

  const openReturnForm = (order: AccountOrder) => {
    if (returnOrderId === order.id) {
      setReturnOrderId(null);
      return;
    }
    setReturnOrderId(order.id);
    const initial: Record<string, { selected: boolean; quantity: number; exchangeSize: string }> =
      {};
    for (const it of order.items) {
      const nextSize = it.sizeSnapshot === "L" ? "XL" : "L";
      initial[it.id] = { selected: true, quantity: 1, exchangeSize: nextSize };
    }
    setReturnSelections(initial);
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrderId) return;
    setReturnNotice(null);
    const items = Object.entries(returnSelections)
      .filter(([, cfg]) => cfg.selected && cfg.quantity > 0)
      .map(([orderItemId, cfg]) => ({
        orderItemId,
        quantity: cfg.quantity,
        ...(returnType === "exchange" ? { exchangeSize: cfg.exchangeSize } : {}),
      }));
    if (items.length === 0) {
      setReturnNotice("Select at least one item from the order.");
      return;
    }
    const res = await fetch("/api/account/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: returnOrderId,
        type: returnType,
        reason: returnReason,
        items,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setReturnNotice(data.error || "Could not submit return request.");
      return;
    }
    setReturnOrderId(null);
    setReturnReason("");
    setReturnNotice("Return/exchange request submitted. Our team will update you shortly.");
    await loadAccountData();
  };

  const handleRemoveWishlist = async (productId: string) => {
    await fetch("/api/account/wishlist", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId }),
    });
    await loadAccountData();
  };

  const handleBeginMfa = async () => {
    setMfaNotice(null);
    const res = await fetch("/api/auth/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "begin" }),
    });
    if (res.ok) {
      const data = await res.json();
      setMfaSecret(data.secret);
      setMfaOtpUri(data.otpAuthUri);
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaNotice(null);
    const res = await fetch("/api/auth/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", code: mfaVerifyCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMfaNotice(data.error || "Invalid code.");
      return;
    }
    setMfaEnabled(true);
    setMfaSecret(null);
    setMfaOtpUri(null);
    setMfaVerifyCode("");
    setMfaNotice("Two-factor authentication is now enabled on your account.");
  };

  const handleDisableMfa = async () => {
    const res = await fetch("/api/auth/mfa", { method: "DELETE" });
    if (res.ok) {
      setMfaEnabled(false);
      setMfaNotice("Two-factor authentication has been disabled.");
    }
  };

  if (!auth.user) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <div className="flex flex-wrap gap-5 border-b border-border pb-3 text-sm font-medium">
          {(
            [
              { id: "login", label: "Sign in" },
              { id: "register", label: "Create account" },
              { id: "forgot", label: "Forgot password" },
              { id: "reset", label: "New password" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                setError(null);
                setNotice(null);
              }}
              className={mode === item.id ? "text-foreground" : "text-muted-foreground"}
            >
              {item.label}
            </button>
          ))}
        </div>

        <h1 className="mt-6 text-2xl font-medium tracking-tight">
          {mode === "login"
            ? "Welcome back"
            : mode === "register"
              ? "Create your DRIP 4 account"
              : mode === "forgot"
                ? "Recover your password"
                : "Set a new password"}
        </h1>

        <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
          {mode === "register" && (
            <>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Full name
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Phone
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </label>
            </>
          )}

          {mode !== "reset" && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Email
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
              />
            </label>
          )}

          {(mode === "login" || mode === "register") && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              Password
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
              />
            </label>
          )}

          {mode === "login" && mfaPrompt && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
              6-digit login code
              <input
                required
                inputMode="numeric"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="h-11 rounded-xl border border-foreground bg-background px-3.5 font-mono text-sm tracking-widest text-foreground"
              />
            </label>
          )}

          {mode === "reset" && (
            <>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Reset code
                <input
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste one-time token"
                  className="h-11 rounded-xl border border-border bg-background px-3.5 font-mono text-xs text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                New Password (min 8 characters)
                <input
                  required
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </label>
            </>
          )}

          {notice && (
            <p className="rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-foreground">
              {notice}
            </p>
          )}
          {error && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="h-11 w-full rounded-full bg-foreground text-sm font-medium text-background disabled:opacity-50"
          >
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create account"
                  : mode === "forgot"
                    ? "Send reset link"
                    : "Update password"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">{auth.user.fullName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {auth.user.email} ·{" "}
            <span className="capitalize">{auth.user.role.replace("_", " ")}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {auth.isStaff && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background"
            >
              <ShieldCheck className="size-4" />
              Open Admin Dashboard
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            <LogOut className="size-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Account Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-border/70 pb-4">
        {(
          [
            { id: "orders", label: `Orders & Returns (${orders.length})` },
            { id: "wishlist", label: `Wishlist (${wishlistProducts.length})` },
            { id: "loyalty", label: `Loyalty (${loyalty?.balance ?? 0} pts)` },
            { id: "security", label: "Security & Privacy" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${
              tab === item.id
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "orders" && (
        <div className="mt-6 space-y-8">
          {returnNotice && (
            <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">
              {returnNotice}
            </p>
          )}

          <section>
            <h2 className="text-base font-medium tracking-tight">Order History</h2>
            {orders.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                You haven&apos;t placed any orders under this account yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {orders.map((o) => (
                  <div key={o.id} className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">{o.orderNumber}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {new Date(o.createdAt).toLocaleDateString()} ·{" "}
                          {o.items
                            .map((i) => `${i.productNameSnapshot} (${i.sizeSnapshot}) ×${i.quantity}`)
                            .join(", ")}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="rounded-full bg-muted px-2.5 py-1 capitalize">
                          {o.status.replace(/_/g, " ")}
                        </span>
                        <span className="text-sm font-semibold tabular-nums">
                          {formatMoneyMinor(o.totalMinor)}
                        </span>
                        {o.fulfillmentStatus === "unfulfilled" &&
                          o.status !== "cancelled" &&
                          o.status !== "failed" &&
                          o.status !== "refunded" &&
                          o.status !== "completed" && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await fetch(`/api/account/orders/${o.id}/cancel`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({}),
                                });
                                if (res.ok) await loadAccountData();
                              }}
                              className="rounded-full border border-destructive/40 px-3 py-1 text-[11px] font-medium text-destructive hover:bg-destructive/10"
                            >
                              Cancel order
                            </button>
                          )}
                        {(o.fulfillmentStatus === "delivered" || o.status === "completed") && (
                          <button
                            type="button"
                            onClick={() => openReturnForm(o)}
                            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-[11px] font-medium hover:bg-muted"
                          >
                            <RotateCcw className="size-3" />
                            Return / Exchange
                          </button>
                        )}
                      </div>
                    </div>

                    {returnOrderId === o.id && (
                      <form
                        onSubmit={handleSubmitReturn}
                        className="mt-4 space-y-3 border-t border-border/70 pt-4 text-xs"
                      >
                        <div className="flex gap-4">
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="radio"
                              checked={returnType === "exchange"}
                              onChange={() => setReturnType("exchange")}
                              className="accent-foreground"
                            />
                            Size Exchange
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="radio"
                              checked={returnType === "return"}
                              onChange={() => setReturnType("return")}
                              className="accent-foreground"
                            />
                            Return for Refund
                          </label>
                        </div>
                        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3">
                          <p className="font-medium text-foreground">Select item(s)</p>
                          {o.items.map((item) => {
                            const sel = returnSelections[item.id] ?? {
                              selected: true,
                              quantity: 1,
                              exchangeSize: "L",
                            };
                            return (
                              <div
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2"
                              >
                                <label className="inline-flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={sel.selected}
                                    onChange={(e) =>
                                      setReturnSelections((prev) => ({
                                        ...prev,
                                        [item.id]: { ...sel, selected: e.target.checked },
                                      }))
                                    }
                                    className="accent-foreground"
                                  />
                                  <span>
                                    {item.productNameSnapshot} (Size {item.sizeSnapshot})
                                  </span>
                                </label>
                                {sel.selected && (
                                  <div className="flex items-center gap-2">
                                    <label className="inline-flex items-center gap-1 text-muted-foreground">
                                      Qty
                                      <input
                                        type="number"
                                        min={1}
                                        max={item.quantity}
                                        value={sel.quantity}
                                        onChange={(e) =>
                                          setReturnSelections((prev) => ({
                                            ...prev,
                                            [item.id]: {
                                              ...sel,
                                              quantity: Math.max(
                                                1,
                                                Math.min(item.quantity, Number(e.target.value) || 1),
                                              ),
                                            },
                                          }))
                                        }
                                        className="h-7 w-14 rounded-lg border border-border bg-background px-2 text-right tabular-nums text-foreground"
                                      />
                                    </label>
                                    {returnType === "exchange" && (
                                      <label className="inline-flex items-center gap-1 text-muted-foreground">
                                        New size
                                        <select
                                          value={sel.exchangeSize}
                                          onChange={(e) =>
                                            setReturnSelections((prev) => ({
                                              ...prev,
                                              [item.id]: { ...sel, exchangeSize: e.target.value },
                                            }))
                                          }
                                          className="h-7 rounded-lg border border-border bg-background px-2 text-foreground"
                                        >
                                          {["S", "M", "L", "XL"].map((sz) => (
                                            <option key={sz} value={sz}>
                                              {sz}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <textarea
                          required
                          rows={2}
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          placeholder="Tell us the size needed or reason for return…"
                          className="w-full rounded-xl border border-border bg-background p-2.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="rounded-full bg-foreground px-4 py-1.5 font-medium text-background"
                          >
                            Submit request
                          </button>
                          <button
                            type="button"
                            onClick={() => setReturnOrderId(null)}
                            className="rounded-full border border-border px-4 py-1.5"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {returns.length > 0 && (
            <section>
              <h2 className="text-base font-medium tracking-tight">Return & Exchange Requests</h2>
              <div className="mt-3 space-y-2.5">
                {returns.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4 text-xs"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {r.orderNumber} · <span className="capitalize">{r.type}</span>
                      </p>
                      <p className="mt-0.5 text-muted-foreground">{r.reason}</p>
                      {r.resolutionNote && (
                        <p className="mt-1 text-foreground">Resolution: {r.resolutionNote}</p>
                      )}
                    </div>
                    <span className="rounded-full border border-border px-3 py-1 capitalize">
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {addresses.length > 0 && (
            <section>
              <h2 className="text-base font-medium tracking-tight">Saved Addresses</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {addresses.map((a) => (
                  <div key={a.id} className="rounded-xl border border-border p-4 text-xs">
                    <p className="font-medium text-foreground">
                      {a.label} — {a.recipientName}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {a.streetAddress}, {a.area}, {a.district}, {a.division}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">{a.phone}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "wishlist" && (
        <section className="mt-6">
          {wishlistProducts.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Your wishlist is empty. Tap the heart icon on any piece in the catalog to save it.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {wishlistProducts.map((p) => (
                <div key={p.id} className="rounded-2xl border border-border p-4">
                  <Link href={`/products/${p.slug}`} className="block">
                    <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-muted/40 p-4">
                      {p.frontImage && (
                        <img
                          src={p.frontImage}
                          alt={p.name}
                          className="h-full w-auto object-contain"
                        />
                      )}
                    </div>
                    <p className="mt-3 text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.priceFormatted}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleRemoveWishlist(p.id)}
                    className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
                  >
                    <Heart className="size-3.5 fill-current" />
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "loyalty" && (
        <section className="mt-6 space-y-6">
          <div className="rounded-2xl border border-border bg-muted/20 p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5" /> DRIP 4 Loyalty Balance
            </p>
            <p className="mt-2 text-3xl font-semibold tabular-nums">
              {loyalty?.balance ?? 0} points
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Redeemable credit value:{" "}
              {formatMoneyMinor((loyalty?.balance ?? 0) * (loyalty?.pointValueMinor ?? 100))} at
              checkout.
            </p>
          </div>

          {loyalty && loyalty.history.length > 0 && (
            <ul className="divide-y divide-border/70 rounded-2xl border border-border px-4 text-xs">
              {loyalty.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-medium text-foreground">{h.reason}</p>
                    <p className="text-muted-foreground">
                      {new Date(h.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {h.pointsDelta > 0 ? `+${h.pointsDelta}` : h.pointsDelta} pts (bal:{" "}
                    {h.balanceAfter})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "security" && (
        <section className="mt-6 space-y-6">
          <div className="rounded-2xl border border-border p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="inline-flex items-center gap-2 text-base font-medium">
                  <KeyRound className="size-4" />
                  Extra login step
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Use a 6-digit code from an app on your phone (Google Authenticator, 1Password, or
                  Authy).
                </p>
              </div>
              <span className="rounded-full border border-border px-3 py-1 text-xs font-medium">
                {mfaEnabled ? "Enabled" : "Not enabled"}
              </span>
            </div>

            {mfaNotice && <p className="mt-3 text-xs text-foreground">{mfaNotice}</p>}

            {!mfaEnabled && !mfaSecret && (
              <button
                type="button"
                onClick={handleBeginMfa}
                className="mt-4 rounded-full bg-foreground px-4 py-2 text-xs font-medium text-background"
              >
                Turn on extra login step
              </button>
            )}

            {mfaSecret && (
              <form onSubmit={handleConfirmMfa} className="mt-4 space-y-3 rounded-xl bg-muted/40 p-4 text-xs">
                <p className="font-medium text-foreground">
                  Add this secret key to your authenticator app:
                </p>
                <p className="break-all rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs">
                  {mfaSecret}
                </p>
                {mfaOtpUri && (
                  <p className="break-all text-[11px] text-muted-foreground">URI: {mfaOtpUri}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    required
                    inputMode="numeric"
                    value={mfaVerifyCode}
                    onChange={(e) => setMfaVerifyCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-full bg-foreground px-4 text-xs font-medium text-background"
                  >
                    Verify & Enable
                  </button>
                </div>
              </form>
            )}

            {mfaEnabled && (
              <button
                type="button"
                onClick={handleDisableMfa}
                className="mt-4 rounded-full border border-destructive/40 px-4 py-2 text-xs font-medium text-destructive hover:bg-destructive/10"
              >
                Turn off extra login step
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-border p-6">
            <h2 className="text-base font-medium">Privacy & Data Export</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Download a JSON archive of your profile, saved addresses, orders, wishlist, reviews,
              and loyalty ledger.
            </p>
            <a
              href="/api/account/export"
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
            >
              <Download className="size-3.5" />
              Download my account data (JSON)
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
