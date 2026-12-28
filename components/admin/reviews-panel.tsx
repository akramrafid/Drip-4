"use client";

import * as React from "react";

interface AdminReviewRow {
  id: string;
  productName: string;
  productSlug: string;
  authorName: string;
  authorEmail: string;
  rating: number;
  title: string | null;
  body: string;
  verifiedPurchase: boolean;
  status: "pending" | "approved" | "rejected";
  adminReply: string | null;
  createdAt: string;
}

export function AdminReviewsPanel() {
  const [reviews, setReviews] = React.useState<AdminReviewRow[]>([]);
  const [filter, setFilter] = React.useState("all");
  const [loading, setLoading] = React.useState(true);
  const [replies, setReplies] = React.useState<Record<string, string>>({});

  const load = React.useCallback(async () => {
    const res = await fetch(`/api/admin/reviews?status=${encodeURIComponent(filter)}`, {
      cache: "no-store",
    });
    if (res.ok) setReviews((await res.json()).reviews ?? []);
  }, [filter]);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/admin/reviews?status=${encodeURIComponent(filter)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) setReviews(data.reviews ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  const moderate = async (id: string, status: "approved" | "rejected", adminReply?: string) => {
    await fetch("/api/admin/reviews", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, adminReply }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Reviews & Moderation</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Approve genuine product feedback, reply publicly, or reject spam.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-9 rounded-full border border-border bg-background px-3 text-xs"
        >
          <option value="all">All reviews</option>
          <option value="pending">Pending moderation</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <p className="py-10 text-sm text-muted-foreground">Loading reviews…</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-border p-12 text-center text-sm text-muted-foreground">
          No customer reviews in this filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <div key={rev.id} className="space-y-3 rounded-2xl border border-border p-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {rev.productName} · {"★".repeat(rev.rating)}
                    {"☆".repeat(5 - rev.rating)}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    By {rev.authorName} ({rev.authorEmail})
                    {rev.verifiedPurchase ? " · Verified Buyer" : ""} ·{" "}
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="rounded-full border border-border px-2.5 py-0.5 capitalize">
                  {rev.status}
                </span>
              </div>

              {rev.title && <p className="font-medium text-foreground">{rev.title}</p>}
              <p className="leading-relaxed text-muted-foreground">{rev.body}</p>

              <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                <input
                  value={replies[rev.id] ?? rev.adminReply ?? ""}
                  onChange={(e) => setReplies((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                  placeholder="Optional public DRIP 4 studio reply…"
                  className="h-8 flex-1 rounded-full border border-border bg-background px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void moderate(rev.id, "approved", replies[rev.id] ?? rev.adminReply ?? undefined)}
                  className="h-8 rounded-full bg-foreground px-3.5 font-medium text-background"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => void moderate(rev.id, "rejected", replies[rev.id] ?? rev.adminReply ?? undefined)}
                  className="h-8 rounded-full border border-border px-3.5 font-medium text-muted-foreground hover:text-destructive"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
