import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { deleteCoupon, updateCoupon } from "@/lib/domain/promotions-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const patchCouponSchema = z.object({
  code: z.string().min(3).max(32).optional(),
  description: z.string().max(200).nullable().optional(),
  type: z.enum(["percentage", "fixed_cart", "free_shipping"]).optional(),
  value: z.number().int().min(0).max(50_000_000).optional(),
  minOrderMinor: z.number().int().min(0).optional(),
  maxDiscountMinor: z.number().int().min(0).nullable().optional(),
  usageLimit: z.number().int().min(1).nullable().optional(),
  perCustomerLimit: z.number().int().min(1).nullable().optional(),
  firstPurchaseOnly: z.boolean().optional(),
  applicableCategoryIds: z.array(z.string()).optional(),
  applicableProductIds: z.array(z.string()).optional(),
  startsAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("coupons:manage");
    const { id } = await context.params;
    const body = patchCouponSchema.parse(await request.json());
    const coupon = updateCoupon(id, body);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "coupon.updated",
      entityType: "coupon",
      entityId: coupon.id,
      summary: `Updated coupon ${coupon.code} (active: ${coupon.isActive})`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ coupon });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("coupons:manage");
    const { id } = await context.params;
    deleteCoupon(id);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "coupon.deleted",
      entityType: "coupon",
      entityId: id,
      summary: `Deleted coupon ${id}`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
