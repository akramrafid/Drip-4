import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StoreShell } from "@/components/store-shell";
import { DEFAULT_OG_IMAGE, formatTitleObject, toAbsoluteMediaUrl } from "@/lib/seo/metadata";
import {
  getCachedPublishedPosts,
  getCachedStorefrontShellData,
} from "@/lib/storefront/cached-catalog";

const BLOG_TITLE = "Streetwear Journal & Sizing Guides | DRIP 4";
const BLOG_DESC =
  "Practical guides on hoodie sizing, GSM fabric weight, washing printed tees, styling tips, and Cash on Delivery across Bangladesh.";

export const metadata: Metadata = {
  title: formatTitleObject(BLOG_TITLE),
  description: BLOG_DESC,
  alternates: { canonical: "/blog" },
  openGraph: {
    title: BLOG_TITLE,
    description: BLOG_DESC,
    url: "/blog",
    type: "website",
    images: [{ url: toAbsoluteMediaUrl(DEFAULT_OG_IMAGE) }],
  },
};

async function BlogIndexContent() {
  const [shell, posts] = await Promise.all([
    getCachedStorefrontShellData(),
    getCachedPublishedPosts(),
  ]);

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
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-foreground">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="font-medium text-foreground">Journal</li>
          </ol>
        </nav>

        <header className="mt-4 max-w-2xl">
          <h1 className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            DRIP 4 Journal
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Straightforward guides on sizing, fabric weight, garment care, and styling hoodies,
            full sleeves, and knit sweaters in Bangladesh.
          </p>
        </header>

        {posts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-border p-10 text-center">
            <p className="text-sm font-medium text-foreground">No articles published yet.</p>
            <Link
              href="/shop"
              className="mt-4 inline-flex rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background"
            >
              Browse the shop
            </Link>
          </div>
        ) : (
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <article
                key={post.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-background transition-colors hover:border-foreground/40"
              >
                <Link
                  href={`/blog/${post.slug}`}
                  className="block aspect-[16/10] w-full overflow-hidden bg-muted/40"
                >
                  {post.coverImage && (
                    <img
                      src={post.coverImage}
                      alt={post.coverAlt || post.title}
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                </Link>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span>{post.authorName}</span>
                    {post.publishedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <time dateTime={post.publishedAt}>
                          {new Date(post.publishedAt).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </time>
                      </>
                    )}
                  </div>
                  <h2 className="mt-2 text-lg font-medium tracking-tight text-foreground">
                    <Link href={`/blog/${post.slug}`} className="hover:underline">
                      {post.title}
                    </Link>
                  </h2>
                  {post.excerpt && (
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                      {post.excerpt}
                    </p>
                  )}
                  <Link
                    href={`/blog/${post.slug}`}
                    className="mt-4 inline-flex text-xs font-medium text-foreground underline underline-offset-4 hover:opacity-80"
                  >
                    Read guide
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </StoreShell>
  );
}

export default function BlogIndexPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading journal…
        </div>
      }
    >
      <BlogIndexContent />
    </Suspense>
  );
}
