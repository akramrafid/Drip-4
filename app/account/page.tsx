import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import { AccountClient } from "@/components/account-client";
import {
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import { listPublishedFooterPages } from "@/lib/domain/cms-service";

async function AccountContent({
  searchParams,
}: {
  searchParams: Promise<{ resetToken?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const products = listPublishedProducts();
  const categories = listAllCategories()
    .filter((c) => c.isVisible)
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
  const settings = getStoreSettingsMap();
  const footerPages = listPublishedFooterPages();

  return (
    <StoreShell
      products={products}
      categories={categories}
      announcementBar={settings.announcement_bar}
      storeName={settings.store_name}
      contactEmail={settings.contact_email}
      footerPages={footerPages}
      themePreset={settings.theme_preset}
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
