import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { paymentMethods, productVariants } from "@/db/schema";
import { StoreShell } from "@/components/store-shell";
import { OrderConfirmationClient } from "@/components/order-confirmation-client";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";
import {
  extractMerchantNumber,
  paymentActionLabelForType,
} from "@/lib/domain/payments-config";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

export const metadata: Metadata = {
  title: "Order Confirmation — DRIP 4",
  description: "Private order confirmation and receipt.",
  robots: { index: false, follow: false },
};

async function OrderConfirmationContent({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ key?: string; payment?: string }>;
}) {
  await connection();
  const { orderNumber } = await params;
  const { key, payment } = await searchParams;

  const order = getOrderByNumberAndAccessKey(orderNumber, key);
  if (!order || !key) {
    notFound();
  }

  const db = getDb();
  const pmRow = db
    .select()
    .from(paymentMethods)
    .where(eq(paymentMethods.code, order.paymentMethodCode))
    .get();

  // Gather active replacement sizes per product for guest exchange form
  const exchangeSizesByProductId: Record<string, string[]> = {};
  for (const item of order.items) {
    if (!item.productId || exchangeSizesByProductId[item.productId]) continue;
    const variants = db
      .select({ size: productVariants.size, stock: productVariants.stockQuantity })
      .from(productVariants)
      .where(eq(productVariants.productId, item.productId))
      .all();
    exchangeSizesByProductId[item.productId] = Array.from(
      new Set(variants.filter((v) => v.stock > 0).map((v) => v.size)),
    );
  }

  const shell = getStorefrontShellData();

  return (
    <StoreShell
      products={shell.products}
      categories={shell.categories}
      announcementBar={shell.settings.announcement_bar}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      storeName={shell.settings.store_name}
      footerPages={shell.footerPages}
      themePreset={shell.settings.theme_preset}
    >
      <OrderConfirmationClient
        order={order}
        accessKey={key}
        paymentCallbackStatus={payment ?? null}
        paymentGuide={
          pmRow
            ? {
                accountNumber: extractMerchantNumber(pmRow.accountDetails),
                actionLabel: paymentActionLabelForType(pmRow.accountType),
                instructions: pmRow.instructions,
              }
            : null
        }
        support={{
          phone: shell.contact.phone,
          whatsapp: shell.contact.whatsapp,
          email: shell.contact.email,
          returnWindowDays: shell.deliverySummary.returnWindowDays,
        }}
        exchangeSizesByProductId={exchangeSizesByProductId}
      />
    </StoreShell>
  );
}

export default function PrivateOrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ key?: string; payment?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading order confirmation…
        </div>
      }
    >
      <OrderConfirmationContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
