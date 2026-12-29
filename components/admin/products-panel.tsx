"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Download, Package, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import {
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnPrimary,
  adminBtnSecondary,
  adminInputClass,
  adminSurfaceClass,
  adminTableWrapClass,
  adminTextareaClass,
  adminTheadClass,
  triggerCsvDownload,
  useAdminTheme,
} from "@/components/admin/admin-ui";
import type { HydratedProduct } from "@/lib/domain/catalog-service";
import { getDhakaDayKey, getDhakaEndOfDayIso, getDhakaStartOfDayIso } from "@/lib/domain/dates";
import { formatMoneyMinor } from "@/lib/domain/money";

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
}

interface VariantDraft {
  id?: string;
  sku: string;
  size: string;
  color: string;
  stockQuantity: number;
  lowStockThreshold: number;
  allowBackorder: boolean;
  isActive: boolean;
}

export function AdminProductsPanel({ canWrite }: { canWrite: boolean }) {
  const { theme } = useAdminTheme();
  const [products, setProducts] = React.useState<HydratedProduct[]>([]);
  const [categories, setCategories] = React.useState<CategoryRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [editing, setEditing] = React.useState<HydratedProduct | "new" | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [uploadingSlot, setUploadingSlot] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Form fields
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [garmentKind, setGarmentKind] = React.useState("tee");
  const [status, setStatus] = React.useState<"draft" | "published" | "archived">("published");
  const [showOnRail, setShowOnRail] = React.useState(true);
  const [priceBdt, setPriceBdt] = React.useState("999");
  const [salePriceBdt, setSalePriceBdt] = React.useState("");
  const [saleStartsAt, setSaleStartsAt] = React.useState("");
  const [saleEndsAt, setSaleEndsAt] = React.useState("");
  const [seoTitle, setSeoTitle] = React.useState("");
  const [seoDescription, setSeoDescription] = React.useState("");
  const [csvModalOpen, setCsvModalOpen] = React.useState(false);
  const [csvText, setCsvText] = React.useState("");
  const [csvBusy, setCsvBusy] = React.useState(false);
  const [description, setDescription] = React.useState("");
  const [detailsCsv, setDetailsCsv] = React.useState("");
  const [frontImage, setFrontImage] = React.useState("");
  const [backImage, setBackImage] = React.useState("");
  const [sideImage, setSideImage] = React.useState("");
  const [gallery, setGallery] = React.useState<{ url: string; alt: string; label?: string }[]>([]);
  const [variants, setVariants] = React.useState<VariantDraft[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/products", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products ?? []);
        setCategories(data.categories ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/products", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setProducts(data.products ?? []);
          setCategories(data.categories ?? []);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openEditor = (target: HydratedProduct | "new") => {
    setError(null);
    setMessage(null);
    setEditing(target);
    if (target === "new") {
      setName("");
      setSlug("");
      setCategoryId(categories[0]?.id ?? "");
      setGarmentKind("tee");
      setStatus("published");
      setShowOnRail(true);
      setPriceBdt("999");
      setSalePriceBdt("");
      setSaleStartsAt("");
      setSaleEndsAt("");
      setSeoTitle("");
      setSeoDescription("");
      setDescription("");
      setDetailsCsv("Boxy fit, Heavyweight cotton");
      setFrontImage("");
      setBackImage("");
      setSideImage("");
      setGallery([]);
      const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
      setVariants(
        ["S", "M", "L", "XL"].map((size) => ({
          sku: `D4-NEW-${rand}-${size}`,
          size,
          color: "Standard",
          stockQuantity: 10,
          lowStockThreshold: 4,
          allowBackorder: false,
          isActive: true,
        })),
      );
    } else {
      setName(target.name);
      setSlug(target.slug);
      setCategoryId(target.categoryId);
      setGarmentKind(target.garmentKind);
      setStatus(target.status);
      setShowOnRail(target.showOnRail);
      setPriceBdt(String(target.basePriceMinor / 100));
      setSalePriceBdt(target.salePriceMinor ? String(target.salePriceMinor / 100) : "");
      setSaleStartsAt(target.saleStartsAt ? getDhakaDayKey(target.saleStartsAt) : "");
      setSaleEndsAt(target.saleEndsAt ? getDhakaDayKey(target.saleEndsAt) : "");
      setSeoTitle(target.seoTitle ?? "");
      setSeoDescription(target.seoDescription ?? "");
      setDescription(target.description ?? "");
      setDetailsCsv(target.details.join(", "));
      setFrontImage(target.frontImage ?? "");
      setBackImage(target.backImage ?? "");
      setSideImage(target.sideImage ?? "");
      setGallery(target.gallery.map((g) => ({ url: g.src, alt: g.alt, label: g.label })));
      setVariants(
        target.variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          size: v.size,
          color: v.color,
          stockQuantity: v.stockQuantity,
          lowStockThreshold: v.lowStockThreshold,
          allowBackorder: v.allowBackorder,
          isActive: v.isActive,
        })),
      );
    }
  };

  const handleUpload = async (
    slot: "front" | "back" | "side" | "gallery",
    file: File | undefined,
  ) => {
    if (!file) return;
    setUploadingSlot(slot);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed.");
        return;
      }
      if (slot === "front") setFrontImage(data.url);
      else if (slot === "back") setBackImage(data.url);
      else if (slot === "side") setSideImage(data.url);
      else setGallery((prev) => [...prev, { url: data.url, alt: name || "Lookbook photo", label: "Lookbook" }]);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const baseMinor = Math.round(Number(priceBdt) * 100);
      const saleMinor = salePriceBdt.trim() ? Math.round(Number(salePriceBdt) * 100) : null;
      const payload = {
        name,
        slug: slug.trim() || undefined,
        categoryId,
        garmentKind,
        status,
        showOnRail,
        basePriceMinor: baseMinor,
        salePriceMinor: saleMinor,
        saleStartsAt: saleStartsAt ? getDhakaStartOfDayIso(saleStartsAt) : null,
        saleEndsAt: saleEndsAt ? getDhakaEndOfDayIso(saleEndsAt) : null,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
        description: description.trim() || null,
        details: detailsCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        frontImage: frontImage.trim() || null,
        backImage: backImage.trim() || null,
        sideImage: sideImage.trim() || null,
        gallery,
        variants,
      };

      const isNew = editing === "new";
      const res = await fetch(
        isNew ? "/api/admin/products" : `/api/admin/products/${(editing as HydratedProduct).id}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save product.");
        return;
      }
      setMessage(isNew ? `Created "${data.product.name}".` : `Saved "${data.product.name}".`);
      setEditing(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (product: HydratedProduct) => {
    const permanent =
      product.status === "draft" &&
      window.confirm(
        `"${product.name}" is a draft. Click OK to permanently delete it (only works if never ordered), or Cancel to archive instead.`,
      );
    if (!permanent) {
      if (!window.confirm(`Archive "${product.name}"? It leaves the shop while keeping order, review, and stock history.`)) {
        return;
      }
    }
    const res = await fetch(
      `/api/admin/products/${product.id}${permanent ? "?mode=permanent" : ""}`,
      { method: "DELETE" },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not archive product.");
      return;
    }
    setMessage(
      data.action === "deleted"
        ? `Permanently deleted draft "${product.name}".`
        : `Archived "${product.name}".`,
    );
    await load();
  };

  const filtered = products.filter((p) =>
    `${p.name} ${p.slug} ${p.categoryLabel} ${p.status}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Products & Variants"
        description="Edits sync immediately to the DRIP 4 interactive rail, search curtain, and catalog pages."
        actions={
          <>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products…"
              className={`${adminInputClass} w-48`}
            />
            <button
              type="button"
              onClick={() => triggerCsvDownload("/api/admin/products/csv", "drip4-products.csv")}
              className={adminBtnSecondary}
            >
              <Download className="size-3.5" />
              Export CSV
            </button>
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCsvModalOpen((v) => !v);
                    setError(null);
                  }}
                  className={adminBtnSecondary}
                >
                  <Upload className="size-3.5" />
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => openEditor("new")}
                  className={adminBtnPrimary}
                >
                  <Plus className="size-3.5" />
                  Add product
                </button>
              </>
            )}
          </>
        }
      />

      {csvModalOpen && canWrite && (
        <div className={`${adminSurfaceClass} space-y-3 p-5 text-xs`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Bulk CSV Import (Update Stock/Prices or Add SKUs)
            </h2>
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <p className="text-muted-foreground">
            Export your current CSV first as a template, edit{" "}
            <code className="font-mono">stock_quantity</code> or{" "}
            <code className="font-mono">base_price_bdt</code>, and paste below.
          </p>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="sku,stock_quantity,base_price_bdt"
            className={`${adminTextareaClass} font-mono`}
          />
          <button
            type="button"
            disabled={csvBusy || !csvText.trim()}
            onClick={async () => {
              setCsvBusy(true);
              try {
                const res = await fetch("/api/admin/products/csv", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ csv: csvText }),
                });
                const data = await res.json();
                if (!res.ok) {
                  setError(data.error || "CSV import failed.");
                } else {
                  setMessage(
                    `CSV imported: ${data.createdProducts} products created, ${data.updatedVariants} variants updated.${data.errors?.length ? ` (${data.errors.length} row warnings)` : ""}`,
                  );
                  setCsvModalOpen(false);
                  setCsvText("");
                  await load();
                }
              } finally {
                setCsvBusy(false);
              }
            }}
            className={adminBtnPrimary}
          >
            {csvBusy ? "Importing…" : "Run CSV Import"}
          </button>
        </div>
      )}

      {message && <AdminNotice>{message}</AdminNotice>}
      {error && !editing && <AdminNotice tone="danger">{error}</AdminNotice>}

      {loading ? (
        <AdminSkeletonTable rows={6} />
      ) : filtered.length === 0 ? (
        <AdminEmptyState
          icon={<Package className="size-5" />}
          title="No matching products"
          description="Clear your search filter or add a new garment to the DRIP 4 catalog."
        />
      ) : (
        <div className={adminTableWrapClass}>
          <table className="w-full text-left text-xs">
            <thead className={adminTheadClass}>
              <tr>
                <th className="px-4 py-3">Piece</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/75">
              {filtered.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-muted/35">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-[var(--admin-thumb-mat)] p-1">
                        {p.frontImage && (
                          <img
                            src={p.frontImage}
                            alt={p.name}
                            className="h-full w-auto object-contain"
                          />
                        )}
                      </div>
                      <div>
                        <p className="font-medium text-foreground">{p.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          /{p.slug} · {p.variants.length} sizes
                          {p.showOnRail ? " · On rail" : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{p.categoryLabel}</td>
                  <td className="px-4 py-3 font-medium tabular-nums text-foreground">
                    {formatMoneyMinor(p.effectivePriceMinor)}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span
                      className={
                        p.totalStock <= 5
                          ? "font-semibold text-[var(--admin-danger)]"
                          : "font-medium text-foreground"
                      }
                    >
                      {p.totalStock} units
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <AdminStatusPill label={p.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canWrite && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditor(p)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          <Pencil className="size-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`Archive ${p.name}`}
                          title={p.status === "draft" ? "Archive or delete draft" : "Archive product"}
                          onClick={() => handleArchive(p)}
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:border-[var(--admin-danger)]/40 hover:text-[var(--admin-danger)]"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-over Product & Variant Editor */}
      {editing &&
        createPortal(
          <div
            data-admin-surface=""
            data-admin-theme={theme}
            className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
          >
            <div className="flex h-full w-full max-w-2xl flex-col border-l border-border bg-card text-foreground shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h2 className="text-base font-semibold tracking-tight">
                  {editing === "new" ? "Add New Product" : `Edit: ${editing.name}`}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>

            <form onSubmit={handleSave} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {error && (
                <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                  {error}
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">
                  Product Name
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Category
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Status
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as "draft" | "published" | "archived")
                    }
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Regular Price (BDT ৳)
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={priceBdt}
                    onChange={(e) => setPriceBdt(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Sale Price (BDT ৳, optional)
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={salePriceBdt}
                    onChange={(e) => setSalePriceBdt(e.target.value)}
                    placeholder="Leave blank for regular price"
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Scheduled Sale Start (optional)
                  <input
                    type="date"
                    value={saleStartsAt}
                    onChange={(e) => setSaleStartsAt(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Scheduled Sale End (optional)
                  <input
                    type="date"
                    value={saleEndsAt}
                    onChange={(e) => setSaleEndsAt(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  SEO Meta Title (optional)
                  <input
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  SEO Meta Description (optional)
                  <input
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="Concise search snippet"
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Garment Silhouette
                  <select
                    value={garmentKind}
                    onChange={(e) => setGarmentKind(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="tee">Tee / Full Sleeve</option>
                    <option value="hoodie">Hoodie</option>
                    <option value="knit">Knit / Sweater</option>
                    <option value="shirt">Shirt</option>
                    <option value="jacket">Jacket</option>
                    <option value="coat">Coat</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={showOnRail}
                    onChange={(e) => setShowOnRail(e.target.checked)}
                    className="accent-foreground"
                  />
                  Show on homepage interactive rail
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">
                  Description
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="rounded-xl border border-border bg-background p-3 text-sm text-foreground"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2">
                  Detail tags (comma-separated)
                  <input
                    value={detailsCsv}
                    onChange={(e) => setDetailsCsv(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
              </div>

              {/* Media Upload Slots */}
              <div className="space-y-3 border-t border-border/70 pt-5">
                <h3 className="text-sm font-medium">Rail Cutouts & Lookbook Media</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      { key: "front", label: "Front Cutout", value: frontImage, set: setFrontImage },
                      { key: "back", label: "Back Cutout", value: backImage, set: setBackImage },
                      { key: "side", label: "Side Cutout", value: sideImage, set: setSideImage },
                    ] as const
                  ).map((slot) => (
                    <div key={slot.key} className="space-y-2 rounded-xl border border-border p-3">
                      <p className="text-xs font-medium">{slot.label}</p>
                      <div className="flex h-24 items-center justify-center rounded-lg bg-muted/40 p-2">
                        {slot.value ? (
                          <img
                            src={slot.value}
                            alt={slot.label}
                            className="h-full w-auto object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-muted-foreground">No image</span>
                        )}
                      </div>
                      <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border py-1.5 text-[11px] font-medium hover:bg-muted">
                        <Upload className="size-3" />
                        <span>{uploadingSlot === slot.key ? "Uploading…" : "Upload"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => void handleUpload(slot.key, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">
                      Lookbook Gallery ({gallery.length})
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-3 py-1 text-[11px] font-medium hover:bg-muted">
                      <Upload className="size-3" />
                      {uploadingSlot === "gallery" ? "Uploading…" : "Add lookbook photo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => void handleUpload("gallery", e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  {gallery.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {gallery.map((g, idx) => (
                        <div key={`${g.url}-${idx}`} className="relative h-16 w-12 overflow-hidden rounded-lg border border-border">
                          <img src={g.url} alt={g.alt} className="size-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setGallery((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-background/90 text-[10px]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Variants Table */}
              <div className="space-y-3 border-t border-border/70 pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium">Size Variants & Stock</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((prev) => [
                        ...prev,
                        {
                          sku: `D4-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
                          size: "XXL",
                          color: "Standard",
                          stockQuantity: 10,
                          lowStockThreshold: 4,
                          allowBackorder: false,
                          isActive: true,
                        },
                      ])
                    }
                    className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted"
                  >
                    + Add size
                  </button>
                </div>

                <div className="space-y-2">
                  {variants.map((v, idx) => (
                    <div key={v.id ?? `new-${idx}`} className="grid grid-cols-12 items-center gap-2">
                      <input
                        required
                        value={v.size}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, size: e.target.value } : row)),
                          )
                        }
                        placeholder="Size"
                        className="col-span-2 h-9 rounded-lg border border-border px-2.5 text-xs"
                      />
                      <input
                        required
                        value={v.sku}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, sku: e.target.value } : row)),
                          )
                        }
                        placeholder="SKU"
                        className="col-span-5 h-9 rounded-lg border border-border px-2.5 text-xs"
                      />
                      <input
                        required
                        type="number"
                        min="0"
                        value={v.stockQuantity}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, stockQuantity: Number(e.target.value) } : row,
                            ),
                          )
                        }
                        placeholder="Stock"
                        className="col-span-3 h-9 rounded-lg border border-border px-2.5 text-xs tabular-nums"
                      />
                      <label className="col-span-2 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={v.isActive}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, isActive: e.target.checked } : row,
                              ),
                            )
                          }
                          className="accent-foreground"
                        />
                        Active
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              <div className="sticky bottom-0 flex justify-end gap-2.5 border-t border-border bg-card py-4">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={adminBtnSecondary}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={adminBtnPrimary}
                >
                  {saving ? "Saving…" : "Save product"}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}
