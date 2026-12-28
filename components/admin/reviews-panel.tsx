"use client";

import * as React from "react";
import { MessageSquare, Star } from "lucide-react";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminSkeletonTable,
  AdminStatusPill,
  adminBtnDanger,
  adminBtnPrimary,
  adminInputClass,
  adminSelectClass,
  adminSurfaceClass,
} from "@/components/admin/admin-ui";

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
      <AdminPageHeader
        title="Reviews & Moderation"
        description="Approve verified customer feedback, publish studio replies, or reject spam."
        actions={
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className={adminSelectClass}
          >
            <option value="all">All reviews</option>
            <option value="pending">Pending moderation</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        }
      />

      {loading ? (
        <AdminSkeletonTable rows={4} />
      ) : reviews.length === 0 ? (
        <AdminEmptyState
          icon={<MessageSquare className="size-5" />}
          title="No customer reviews in this filter"
          description="Product reviews submitted from garment detail pages appear here for approval before going live."
        />
      ) : (
        <div className="space-y-3">
          {reviews.map((rev) => (
            <div key={rev.id} className={`${adminSurfaceClass} space-y-3 p-5 text-xs`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{rev.productName}</p>
                    <span
                      aria-label={`${rev.rating} out of 5 stars`}
                      className="inline-flex items-center gap-0.5 text-foreground"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`size-3.5 ${
                            n <= rev.rating ? "fill-foreground text-foreground" : "text-border"
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    By {rev.authorName} ({rev.authorEmail})
                    {rev.verifiedPurchase ? " · Verified Buyer" : ""} ·{" "}
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <AdminStatusPill label={rev.status} />
              </div>

              {rev.title && <p className="font-semibold text-foreground">{rev.title}</p>}
              <p className="leading-relaxed text-muted-foreground">{rev.body}</p>

              <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                <input
                  value={replies[rev.id] ?? rev.adminReply ?? ""}
                  onChange={(e) => setReplies((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                  placeholder="Optional public DRIP 4 studio reply…"
                  className={`${adminInputClass} h-8 flex-1`}
                />
                <button
                  type="button"
                  onClick={() =>
                    void moderate(rev.id, "approved", replies[rev.id] ?? rev.adminReply ?? undefined)
                  }
                  className={`${adminBtnPrimary} h-8 px-3.5`}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void moderate(rev.id, "rejected", replies[rev.id] ?? rev.adminReply ?? undefined)
                  }
                  className={adminBtnDanger}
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
