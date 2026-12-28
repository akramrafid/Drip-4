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

export function AdminCmsPanel() {
  const [pages, setPages] = React.useState<CmsPageRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editing, setEditing] = React.useState<CmsPageRow | "new" | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [excerpt, setExcerpt] = React.useState("");
  const [contentMarkdown, setContentMarkdown] = React.useState("");
  const [status, setStatus] = React.useState<"draft" | "published">("published");
  const [showInFooter, setShowInFooter] = React.useState(true);
  const [seoTitle, setSeoTitle] = React.useState("");
  const [seoDescription, setSeoDescription] = React.useState("");

  const load = React.useCallback(async () => {
    const res = await fetch("/api/admin/pages", { cache: "no-store" });
    if (res.ok) setPages((await res.json()).pages ?? []);
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/pages", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) setPages(data.pages ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openEditor = (target: CmsPageRow | "new") => {
    setEditing(target);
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNew = editing === "new";
    const res = await fetch("/api/admin/pages", {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(isNew ? {} : { id: (editing as CmsPageRow).id }),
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
    setEditing(null);
    await load();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this CMS page?")) return;
    await fetch("/api/admin/pages", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Storefront CMS Pages"
        description="Publish and edit About, FAQ, Contact, Shipping & Returns, and Legal pages without code deployments."
        actions={
          <button type="button" onClick={() => openEditor("new")} className={adminBtnPrimary}>
            <Plus className="size-3.5" /> New page
          </button>
        }
      />

      {notice && <AdminNotice>{notice}</AdminNotice>}

      {loading ? (
        <AdminSkeletonTable rows={6} />
      ) : (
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
                        onClick={() => openEditor(pg)}
                        className={`${adminBtnSecondary} h-7 px-2.5`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(pg.id)}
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

      {editing && (
        <form onSubmit={handleSave} className={`${adminSurfaceClass} space-y-4 p-6`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {editing === "new" ? "Create CMS Page" : `Edit: ${editing.title}`}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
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
            Markdown Content (# Heading, ## Subheading, - Bullets, **Bold**, [Link](/path))
            <textarea
              required
              rows={8}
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
    </div>
  );
}
