import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrderDetailById } from "@/lib/domain/orders-service";
import { recordOrderRefund } from "@/lib/domain/returns-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

const refundSchema = z
  .object({
    amountMinor: z.number().int().min(100, "Refund amount must be at least ৳1.").optional(),
    cashAmountMinor: z.number().int().min(0).optional(),
    giftCardAmountMinor: z.number().int().min(0).optional(),
    reason: z.string().min(3, "Provide a refund reason.").max(400),
    restockAll: z.boolean().optional(),
    restockItems: z
      .array(
        z.object({
          variantId: z.string().min(1),
          quantity: z.number().int().min(1),
        }),
      )
      .optional(),
    providerRefundId: z.string().max(120).nullable().optional(),
  })
  .refine(
    (data) =>
      (data.amountMinor ?? 0) > 0 ||
      (data.cashAmountMinor ?? 0) + (data.giftCardAmountMinor ?? 0) > 0,
    { message: "Specify a positive refund amount." },
  );

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:refund");
    const { id } = await context.params;
    const body = refundSchema.parse(await request.json());

    const result = recordOrderRefund({
      orderId: id,
      amountMinor: body.amountMinor,
      cashAmountMinor: body.cashAmountMinor,
      giftCardAmountMinor: body.giftCardAmountMinor,
      reason: body.reason,
      restockAll: body.restockAll,
      restockItems: body.restockItems,
      providerRefundId: body.providerRefundId,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    return NextResponse.json(
      { refund: result.refund, order: getOrderDetailById(id) },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
