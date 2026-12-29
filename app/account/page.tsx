import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { AccountClient } from "@/components/account-client";
import { getStorefrontShellData } from "@/lib/storefront/shell-data";

async function AccountContent({
  searchParams,
}: {
  searchParams: Promise<{ resetToken?: string }>;
}) {
  await connection();
  const params = await searchParams;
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
      <AccountClient initialResetToken={params.resetToken || ""} />
    </StoreShell>
  );
}

export default function AccountPage(props: {
  searchParams: Promise<{ resetToken?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading account…
        </div>
      }
    >
      <AccountContent searchParams={props.searchParams} />
    </Suspense>
  );
}
