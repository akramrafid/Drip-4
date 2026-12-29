import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SafeMarkdownContent } from "@/components/safe-markdown";
import { StoreShell } from "@/components/store-shell";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { formatTitleObject, toAbsoluteMediaUrl } from "@/lib/seo/metadata";
import { buildArticleJsonLd } from "@/lib/seo/structured-data";
import {
  getCachedPostBySlug,
  getCachedProductBySlug,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const post = await getCachedPostBySlug(slug);
  if (!post) return { title: "Article Not Found | DRIP 4" };

  const title = post.seoTitle?.trim() || `${post.title} | DRIP 4`;
  const description = post.seoDescription?.trim() || post.excerpt || `${post.title} — DRIP 4.`;
  const canonicalPath = `/blog/${post.slug}`;
  const ogImg = toAbsoluteMediaUrl(post.coverImage);

  return {
    title: formatTitleObject(title),
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      type: "article",
      images: [{ url: ogImg }],
    },
  };
}

async function BlogArticleContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [post, shell] = await Promise.all([
    getCachedPostBySlug(slug),
    getCachedStorefrontShellData(),
  ]);
  if (!post) notFound();

  const relatedProductsRaw = await Promise.all(
    post.relatedProductSlugs.slice(0, 4).map((s) => getCachedProductBySlug(s)),
  );
  const relatedProducts = relatedProductsRaw.filter((p): p is NonNullable<typeof p> => Boolean(p));
  const relatedCategory = post.categorySlug
    ? shell.categories.find((c) => c.slug === post.categorySlug)
    : null;

  const jsonLd = buildArticleJsonLd({
    slug: post.slug,
    title: post.title,
    description: post.seoDescription || post.excerpt || post.title,
    authorName: post.authorName,
    coverImage: post.coverImage,
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
  });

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-foreground">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/blog" className="hover:text-foreground">
                Journal
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="truncate font-medium text-foreground">{post.title}</li>
          </ol>
        </nav>

        <header className="mt-4">
          <h1 className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            {post.title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>By {post.authorName}</span>
            {post.publishedAt && (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={post.publishedAt}>
                  {new Date(post.publishedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </time>
              </>
            )}
          </div>
        </header>

        {post.coverImage && (
          <figure className="mt-6 overflow-hidden rounded-2xl border border-border/70 bg-muted/30">
            <img
              src={post.coverImage}
              alt={post.coverAlt || post.title}
              className="max-h-[460px] w-full object-cover"
            />
          </figure>
        )}

        <div className="mt-6">
          <SafeMarkdownContent content={post.contentMarkdown} suppressH1 />
        </div>

        {relatedProducts.length > 0 && (
          <section className="mt-12 border-t border-border/70 pt-8">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-medium tracking-tight text-foreground">
                Featured in this guide
              </h2>
              {relatedCategory && (
                <Link
                  href={`/shop/${relatedCategory.slug}`}
                  className="text-xs font-medium text-foreground underline underline-offset-4 hover:opacity-80"
                >
                  Shop all {relatedCategory.name}
                </Link>
              )}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {relatedProducts.map((p) => (
                <Link
                  key={p.id}
                  href={`/products/${p.slug}`}
                  className="group flex flex-col rounded-2xl border border-border/70 p-3 transition-colors hover:border-foreground/40"
                >
                  <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-muted/40 p-3">
                    {p.frontImage && (
                      <img
                        src={p.frontImage}
                        alt={p.name}
                        className="h-full w-auto object-contain transition-transform group-hover:scale-[1.03]"
                      />
                    )}
                  </div>
                  <p className="mt-3 truncate text-xs font-medium text-foreground sm:text-sm">
                    {p.name}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                    {p.priceFormatted}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>
    </StoreShell>
  );
}

export default function BlogArticlePage(props: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading article…
        </div>
      }
    >
      <BlogArticleContent params={props.params} />
    </Suspense>
  );
}
