import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { OrderTrackClient } from "@/components/order-track-client";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

export const metadata: Metadata = {
  title: "Track Order",
  description: "Check live delivery status for your DRIP 4 order using your order number and phone.",
  robots: { index: false, follow: false },
};

async function TrackContent({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const shell = getStorefrontShellData();

  return (
    <StoreShell
      categories={shell.categories}
      announcementBar={shell.settings.announcement_bar}
      deliverySummary={shell.deliverySummary}
      contact={shell.contact}
      enabledPaymentNames={shell.enabledPaymentNames}
      storeName={shell.settings.store_name}
      footerPages={shell.footerPages}
      themePreset={shell.settings.theme_preset}
    >
      <OrderTrackClient initialOrderNumber={params.order || ""} />
    </StoreShell>
  );
}

export default function TrackOrderPage(props: {
  searchParams: Promise<{ order?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading order tracker…
        </div>
      }
    >
      <TrackContent searchParams={props.searchParams} />
    </Suspense>
  );
}
