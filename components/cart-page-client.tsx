"use client";

import * as React from "react";
import Link from "next/link";
import { MessageCircle, Minus, Plus, ShoppingBag } from "lucide-react";
import { useStore } from "@/components/store-shell";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { formatMoneyMinor } from "@/lib/domain/money";
import type {
  StorefrontContactInfo,
  StorefrontDeliverySummary,
} from "@/lib/storefront/shell-data";

export function CartPageClient({
  products,
  deliverySummary,
  contact,
}: {
  products: HydratedProduct[];
  deliverySummary: StorefrontDeliverySummary;
  contact: StorefrontContactInfo;
}) {
  const { cart, addToCart, updateCartQuantity, removeCartVariant, swapCartVariant } = useStore();
  const [busyAddId, setBusyAddId] = React.useState<string | null>(null);

  if (!cart) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-muted-foreground">
        Loading your bag…
      </div>
    );
  }

  const bagSlugs = new Set(cart.items.map((i) => i.slug));
  const addOnIdeas = products
    .filter((p) => !bagSlugs.has(p.slug) && p.totalStock > 0)
    .slice(0, 2);

  const freeDhakaOver = deliverySummary.dhakaFreeOverMinor;
  const remainingForFree =
    freeDhakaOver !== null ? Math.max(0, freeDhakaOver - cart.subtotalMinor) : null;

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <ShoppingBag className="mx-auto size-10 text-muted-foreground/50" strokeWidth={1.3} />
        <h1 className="mt-4 text-2xl font-medium tracking-tight">Your bag is empty</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Browse our hoodies, full sleeves, and knitwear to add pieces to your bag.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/shop"
            className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-background"
          >
            Shop all pieces
          </Link>
          <Link
            href="/"
            className="rounded-full border border-border px-6 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-10">
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Your Bag</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        {cart.itemCount} {cart.itemCount === 1 ? "piece" : "pieces"} in your bag
      </p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-start">
        <div className="space-y-6">
          {remainingForFree !== null && (
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-foreground">
              {remainingForFree === 0 ? (
                <span>You unlocked free delivery inside Dhaka.</span>
              ) : (
                <span>
                  Add <strong>{formatMoneyMinor(remainingForFree)}</strong> more for free delivery
                  inside Dhaka.
                </span>
              )}
            </div>
          )}

          <ul className="divide-y divide-border/80 rounded-2xl border border-border px-5">
            {cart.items.map((line) => {
              const prod = products.find((p) => p.slug === line.slug);
              const sizeChoices =
                prod?.variants.filter((v) => v.inStock || v.id === line.variantId) ?? [];

              return (
                <li key={line.itemId} className="flex gap-4 py-5">
                  <Link
                    href={`/products/${line.slug}`}
                    className="flex h-28 w-22 shrink-0 items-center justify-center rounded-xl bg-muted/45 p-2"
                  >
                    {line.image && (
                      <img
                        src={line.image}
                        alt={line.name}
                        className="h-full w-auto object-contain"
                      />
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/products/${line.slug}`}
                          className="block truncate text-sm font-medium text-foreground hover:underline sm:text-base"
                        >
                          {line.name}
                        </Link>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {sizeChoices.length > 1 ? (
                            <label className="inline-flex items-center gap-1.5">
                              <span>Size</span>
                              <select
                                aria-label={`Size for ${line.name}`}
                                value={line.variantId}
                                onChange={(e) =>
                                  void swapCartVariant(line.variantId, e.target.value, line.quantity)
                                }
                                className="rounded-lg border border-border bg-background px-2 py-0.5 text-xs text-foreground"
                              >
                                {sizeChoices.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.size}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <span>Size {line.size}</span>
                          )}
                          <span>· {formatMoneyMinor(line.unitPriceMinor)} each</span>
                        </div>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatMoneyMinor(line.lineTotalMinor)}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-full border border-border">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${line.name}`}
                          onClick={() => void updateCartQuantity(line.variantId, -1)}
                          className="inline-flex size-8 items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="min-w-8 text-center text-xs font-medium tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${line.name}`}
                          onClick={() => void updateCartQuantity(line.variantId, 1)}
                          className="inline-flex size-8 items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void removeCartVariant(line.variantId)}
                        className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Add-on Ideas */}
          {addOnIdeas.length > 0 && (
            <section className="space-y-3 pt-2">
              <h2 className="text-sm font-medium text-foreground">You might also like</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {addOnIdeas.map((p) => {
                  const firstInStock = p.variants.find((v) => v.inStock);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                    >
                      <Link
                        href={`/products/${p.slug}`}
                        className="flex min-w-0 items-center gap-3"
                      >
                        <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-muted/45 p-1">
                          {p.frontImage && (
                            <img
                              src={p.frontImage}
                              alt={p.name}
                              className="h-full w-auto object-contain"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-foreground">{p.name}</p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {p.priceFormatted}
                          </p>
                        </div>
                      </Link>
                      {firstInStock && (
                        <button
                          type="button"
                          disabled={busyAddId === p.id}
                          onClick={async () => {
                            setBusyAddId(p.id);
                            try {
                              await addToCart(firstInStock.id, 1);
                            } finally {
                              setBusyAddId(null);
                            }
                          }}
                          className="shrink-0 rounded-full border border-border px-3 py-1.5 text-[11px] font-medium hover:bg-muted"
                        >
                          {busyAddId === p.id ? "Adding…" : `+ Add (${firstInStock.size})`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Summary */}
        <aside className="space-y-4 rounded-2xl border border-border bg-muted/20 p-6 lg:sticky lg:top-24">
          <h2 className="text-base font-medium">Summary</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="font-semibold tabular-nums">
                {formatMoneyMinor(cart.subtotalMinor)}
              </dd>
            </div>
            <div className="flex justify-between text-xs">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd className="text-muted-foreground">
                {deliverySummary.minDeliveryMinor > 0
                  ? `From ${formatMoneyMinor(deliverySummary.minDeliveryMinor)}`
                  : "Calculated at checkout"}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            Delivery and discounts are added at checkout.
          </p>
          <Link
            href="/checkout"
            className="inline-flex h-12 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-92"
          >
            Checkout · {formatMoneyMinor(cart.subtotalMinor)}
          </Link>
          {contact.whatsapp && (
            <a
              href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent("Hi DRIP 4, I have a question about my shopping bag.")}`}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted"
            >
              <MessageCircle className="size-3.5" />
              Need help on WhatsApp?
            </a>
          )}
        </aside>
      </div>
    </div>
  );
}
