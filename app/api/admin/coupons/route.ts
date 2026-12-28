import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { createCoupon, listCoupons } from "@/lib/domain/promotions-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const createCouponSchema = z.object({
  code: z.string().min(3).max(32),
  description: z.string().max(200).nullable().optional(),
  type: z.enum(["percentage", "fixed_cart", "free_shipping"]),
  value: z.number().int().min(0).max(50_000_000),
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

export async function GET() {
  await connection();
  try {
    await requirePermission("coupons:manage");
    const coupons = listCoupons();
    return NextResponse.json({ coupons });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("coupons:manage");
    const body = createCouponSchema.parse(await request.json());
    const coupon = createCoupon(body);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "coupon.created",
      entityType: "coupon",
      entityId: coupon.id,
      summary: `Created coupon ${coupon.code} (${coupon.type})`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ coupon }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
