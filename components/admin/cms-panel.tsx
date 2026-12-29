"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Plus, Trash2 } from "lucide-react";
import {
  AdminNotice,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSelectClass,
  adminSurfaceClass,
  adminTableWrapClass,
  adminTextareaClass,
  adminTheadClass,
} from "@/components/admin/admin-ui";

interface CmsPageRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  contentMarkdown: string;
  status: "draft" | "published";
  showInFooter: boolean;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
}

interface BlogPostRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  contentMarkdown: string;
  coverImage: string | null;
  coverAlt: string | null;
  authorName: string;
  categorySlug: string | null;
  relatedProductSlugs: string[];
  status: "draft" | "published";
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
}

const MARKDOWN_HINT =
  "Supports # Heading, ## Subheading, - Bullets, 1. Numbered lists, | Tables |, ![Alt](/path), **Bold**, [Internal](/shop), and [External](https://...).";

export function AdminCmsPanel() {
  const [section, setSection] = React.useState<"pages" | "posts">("pages");
  const [pages, setPages] = React.useState<CmsPageRow[]>([]);
  const [posts, setPosts] = React.useState<BlogPostRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editingPage, setEditingPage] = React.useState<CmsPageRow | "new" | null>(null);
  const [editingPost, setEditingPost] = React.useState<BlogPostRow | "new" | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // Page fields
  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [excerpt, setExcerpt] = React.useState("");
  const [contentMarkdown, setContentMarkdown] = React.useState("");
  const [status, setStatus] = React.useState<"draft" | "published">("published");
  const [showInFooter, setShowInFooter] = React.useState(true);
  const [seoTitle, setSeoTitle] = React.useState("");
  const [seoDescription, setSeoDescription] = React.useState("");

  // Post extra fields
  const [coverImage, setCoverImage] = React.useState("");
  const [coverAlt, setCoverAlt] = React.useState("");
  const [authorName, setAuthorName] = React.useState("DRIP 4 Studio");
  const [categorySlug, setCategorySlug] = React.useState("");
  const [relatedSlugsCsv, setRelatedSlugsCsv] = React.useState("");

  const loadAll = React.useCallback(async () => {
    const [pagesRes, postsRes] = await Promise.all([
      fetch("/api/admin/pages", { cache: "no-store" }),
      fetch("/api/admin/posts", { cache: "no-store" }),
    ]);
    if (pagesRes.ok) setPages((await pagesRes.json()).pages ?? []);
    if (postsRes.ok) setPosts((await postsRes.json()).posts ?? []);
  }, []);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/pages", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/posts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([pagesData, postsData]) => {
        if (!active) return;
        if (pagesData) setPages(pagesData.pages ?? []);
        if (postsData) setPosts(postsData.posts ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openPageEditor = (target: CmsPageRow | "new") => {
    setEditingPost(null);
    setEditingPage(target);
    setNotice(null);
    if (target === "new") {
      setTitle("");
      setSlug("");
      setExcerpt("");
      setContentMarkdown("# Page Title\n\nWrite storefront content using clean Markdown.");
      setStatus("published");
      setShowInFooter(true);
      setSeoTitle("");
      setSeoDescription("");
    } else {
      setTitle(target.title);
      setSlug(target.slug);
      setExcerpt(target.excerpt ?? "");
      setContentMarkdown(target.contentMarkdown);
      setStatus(target.status);
      setShowInFooter(target.showInFooter);
      setSeoTitle(target.seoTitle ?? "");
      setSeoDescription(target.seoDescription ?? "");
    }
  };

  const openPostEditor = (target: BlogPostRow | "new") => {
    setEditingPage(null);
    setEditingPost(target);
    setNotice(null);
    if (target === "new") {
      setTitle("");
      setSlug("");
      setExcerpt("");
      setContentMarkdown(
        "Answer the main question in the first sentence.\n\n## Key steps\n1. Step one\n2. Step two\n\nBrowse [Hoodies](/shop/hoodies).",
      );
      setCoverImage("");
      setCoverAlt("");
      setAuthorName("DRIP 4 Studio");
      setCategorySlug("hoodies");
      setRelatedSlugsCsv("");
      setStatus("draft");
      setSeoTitle("");
      setSeoDescription("");
    } else {
      setTitle(target.title);
      setSlug(target.slug);
      setExcerpt(target.excerpt ?? "");
      setContentMarkdown(target.contentMarkdown);
      setCoverImage(target.coverImage ?? "");
      setCoverAlt(target.coverAlt ?? "");
      setAuthorName(target.authorName || "DRIP 4 Studio");
      setCategorySlug(target.categorySlug ?? "");
      setRelatedSlugsCsv((target.relatedProductSlugs ?? []).join(", "));
      setStatus(target.status);
      setSeoTitle(target.seoTitle ?? "");
      setSeoDescription(target.seoDescription ?? "");
    }
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNew = editingPage === "new";
    const res = await fetch("/api/admin/pages", {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(isNew ? {} : { id: (editingPage as CmsPageRow).id }),
        title,
        slug: slug.trim() || undefined,
        excerpt: excerpt.trim() || null,
        contentMarkdown,
        status,
        showInFooter,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not save page.");
      return;
    }
    setNotice(`Saved page "${data.page.title}" (/pages/${data.page.slug}).`);
    setEditingPage(null);
    await loadAll();
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNew = editingPost === "new";
    const relatedProductSlugs = relatedSlugsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/admin/posts", {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(isNew ? {} : { id: (editingPost as BlogPostRow).id }),
        title,
        slug: slug.trim() || undefined,
        excerpt: excerpt.trim() || null,
        contentMarkdown,
        coverImage: coverImage.trim() || null,
        coverAlt: coverAlt.trim() || null,
        authorName: authorName.trim() || "DRIP 4 Studio",
        categorySlug: categorySlug.trim() || null,
        relatedProductSlugs,
        status,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not save blog post.");
      return;
    }
    setNotice(`Saved article "${data.post.title}" (/blog/${data.post.slug}).`);
    setEditingPost(null);
    await loadAll();
  };

  const handleDeletePage = async (id: string) => {
    if (!window.confirm("Delete this CMS page?")) return;
    await fetch("/api/admin/pages", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await loadAll();
  };

  const handleDeletePost = async (id: string) => {
    if (!window.confirm("Delete this blog post?")) return;
    await fetch("/api/admin/posts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="CMS Pages & Blog"
        description="Edit store info pages (/pages/*) and publish sizing, care, and style guides (/blog/*)."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSection("pages");
                  setEditingPost(null);
                }}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  section === "pages"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Info Pages ({pages.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSection("posts");
                  setEditingPage(null);
                }}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  section === "posts"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Blog Posts ({posts.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => (section === "pages" ? openPageEditor("new") : openPostEditor("new"))}
              className={adminBtnPrimary}
            >
              <Plus className="size-3.5" /> {section === "pages" ? "New page" : "New post"}
            </button>
          </div>
        }
      />

      {notice && <AdminNotice>{notice}</AdminNotice>}

      {loading ? (
        <AdminSkeletonTable rows={6} />
      ) : section === "pages" ? (
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Footer</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {pages.map((pg) => (
                <tr key={pg.id} className="hover:bg-muted/35">
                  <td className="px-4 py-3 font-medium text-foreground">{pg.title}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                    /pages/{pg.slug}
                  </td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={pg.status} />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {pg.showInFooter ? "Visible" : "Hidden"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/pages/${pg.slug}`}
                        target="_blank"
                        className={`${adminBtnSecondary} h-7 px-2.5`}
                      >
                        View <ArrowUpRight className="size-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => openPageEditor(pg)}
                        className={`${adminBtnSecondary} h-7 px-2.5`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePage(pg.id)}
                        aria-label={`Delete ${pg.title}`}
                        className="inline-flex size-7 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-[var(--admin-danger)]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Article</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {posts.map((post) => (
                <tr key={post.id} className="hover:bg-muted/35">
                  <td className="px-4 py-3 font-medium text-foreground">{post.title}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                    /blog/{post.slug}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{post.categorySlug || "—"}</td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={post.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {post.status === "published" && (
                        <Link
                          href={`/blog/${post.slug}`}
                          target="_blank"
                          className={`${adminBtnSecondary} h-7 px-2.5`}
                        >
                          View <ArrowUpRight className="size-3" />
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openPostEditor(post)}
                        className={`${adminBtnSecondary} h-7 px-2.5`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePost(post.id)}
                        aria-label={`Delete ${post.title}`}
                        className="inline-flex size-7 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-[var(--admin-danger)]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingPage && (
        <form onSubmit={handleSavePage} className={`${adminSurfaceClass} space-y-4 p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {editingPage === "new" ? "Create Info Page" : `Edit Page: ${editingPage.title}`}
            </h2>
            <button
              type="button"
              onClick={() => setEditingPage(null)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Title
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={adminInputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Slug
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="about"
                className={`${adminInputClass} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "draft" | "published")}
                className={adminSelectClass}
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Short Excerpt
            <input
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="1–2 sentence summary"
              className={adminInputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Markdown Content ({MARKDOWN_HINT})
            <textarea
              required
              rows={10}
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              className={`${adminTextareaClass} font-mono`}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              placeholder="SEO Title (under 60 chars)"
              className={adminInputClass}
            />
            <input
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="SEO Meta Description (under 155 chars)"
              className={adminInputClass}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={showInFooter}
                onChange={(e) => setShowInFooter(e.target.checked)}
                className="accent-foreground"
              />
              Show link in storefront footer
            </label>
            <button type="submit" className={adminBtnPrimary}>
              Save page
            </button>
          </div>
        </form>
      )}

      {editingPost && (
        <form onSubmit={handleSavePost} className={`${adminSurfaceClass} space-y-4 p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {editingPost === "new" ? "Create Blog Post" : `Edit Post: ${editingPost.title}`}
            </h2>
            <button
              type="button"
              onClick={() => setEditingPost(null)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Headline
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={adminInputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Slug
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="how-to-pick-hoodie-size"
                className={`${adminInputClass} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "draft" | "published")}
                className={adminSelectClass}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Cover Photo URL
              <input
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder="/lookbook/chocolate-hoodie-back.jpeg"
                className={adminInputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Cover Alt Text
              <input
                value={coverAlt}
                onChange={(e) => setCoverAlt(e.target.value)}
                placeholder="Describe what is in the photo"
                className={adminInputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Author
              <input
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className={adminInputClass}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Linked Category Slug
              <input
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                placeholder="hoodies"
                className={`${adminInputClass} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Related Product Slugs (comma-separated)
              <input
                value={relatedSlugsCsv}
                onChange={(e) => setRelatedSlugsCsv(e.target.value)}
                placeholder="chocolate-hoodie, bredrin-black-hoodie"
                className={`${adminInputClass} font-mono`}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Excerpt
            <input
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="Short 1–2 line summary shown on /blog"
              className={adminInputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Markdown Body ({MARKDOWN_HINT})
            <textarea
              required
              rows={10}
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              className={`${adminTextareaClass} font-mono`}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              placeholder="SEO Title (optional)"
              className={adminInputClass}
            />
            <input
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="SEO Meta Description (optional)"
              className={adminInputClass}
            />
          </div>
          <div className="flex justify-end">
            <button type="submit" className={adminBtnPrimary}>
              Save blog post
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
