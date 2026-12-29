import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { REVIEW_STATUSES } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { listAllReviewsAdmin, moderateReview } from "@/lib/domain/reviews-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";
import { revalidateCatalogCache } from "@/lib/storefront/cache-invalidate";

const patchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(REVIEW_STATUSES).optional(),
  adminReply: z.string().max(1000).nullable().optional(),
});

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("reviews:moderate");
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? undefined;
    const reviews = listAllReviewsAdmin(status);
    return NextResponse.json({ reviews });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("reviews:moderate");
    const body = patchSchema.parse(await request.json());
    const review = moderateReview(body.id, {
      status: body.status,
      adminReply: body.adminReply,
    });
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "review.moderated",
      entityType: "review",
      entityId: review.id,
      summary: `Moderated review by ${review.authorName} -> ${review.status}`,
      ipAddress: getClientIp(request),
    });
    revalidateCatalogCache();
    return NextResponse.json({ review });
  } catch (err) {
    return handleApiError(err);
  }
}
