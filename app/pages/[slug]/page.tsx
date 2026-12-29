import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SafeMarkdownContent } from "@/components/safe-markdown";
import { StoreShell } from "@/components/store-shell";
import { buildCmsPageMetadata } from "@/lib/seo/metadata";
import {
  getCachedCmsPageBySlug,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const page = await getCachedCmsPageBySlug(slug);
  if (!page) return { title: "Page Not Found | DRIP 4" };
  return buildCmsPageMetadata(page);
}

async function CmsPageContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [page, shell] = await Promise.all([
    getCachedCmsPageBySlug(slug),
    getCachedStorefrontShellData(),
  ]);
  if (!page) notFound();

  const startsWithH1 = /^\s*#\s+/m.test(page.contentMarkdown);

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
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        {!startsWithH1 && (
          <h1 className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            {page.title}
          </h1>
        )}
        <SafeMarkdownContent content={page.contentMarkdown} suppressH1={!startsWithH1} />
      </article>
    </StoreShell>
  );
}

export default function PublicCmsPage(props: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading page…
        </div>
      }
    >
      <CmsPageContent params={props.params} />
    </Suspense>
  );
}
