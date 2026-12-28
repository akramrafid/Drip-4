import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { StoreShell } from "@/components/store-shell";
import {
  getStoreSettingsMap,
  listAllCategories,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import {
  getPublishedCmsPageBySlug,
  listPublishedFooterPages,
} from "@/lib/domain/cms-service";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const page = getPublishedCmsPageBySlug(slug);
  if (!page) return { title: "Page Not Found — DRIP 4" };
  return {
    title: page.seoTitle || `${page.title} — DRIP 4`,
    description: page.seoDescription || page.excerpt || undefined,
  };
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(\/[^)\s]*\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const m = token.match(/^\[([^\]]+)\]\((\/[^)\s]*)\)$/);
      if (m) {
        tokens.push(
          <Link
            key={key++}
            href={m[2]}
            className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
          >
            {m[1]}
          </Link>,
        );
      } else {
        tokens.push(token);
      }
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

function SafeMarkdownArticle({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={key++} className="my-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2));
      continue;
    }
    flushList();
    if (line.startsWith("# ")) {
      blocks.push(
        <h1 key={key++} className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
          {renderInlineMarkdown(line.slice(2))}
        </h1>,
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={key++} className="mt-8 text-lg font-medium tracking-tight text-foreground">
          {renderInlineMarkdown(line.slice(3))}
        </h2>,
      );
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={key++} className="mt-6 text-base font-medium text-foreground">
          {renderInlineMarkdown(line.slice(4))}
        </h3>,
      );
    } else {
      blocks.push(
        <p key={key++} className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {renderInlineMarkdown(line)}
        </p>,
      );
    }
  }
  flushList();

  return <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">{blocks}</article>;
}

async function CmsPageContent({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const page = getPublishedCmsPageBySlug(slug);
  if (!page) notFound();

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
      <SafeMarkdownArticle content={page.contentMarkdown} />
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
