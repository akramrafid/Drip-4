import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cancelOrderByShopper,
  getCustomerOrderById,
} from "@/lib/domain/orders-service";
import { assertSameOrigin, handleApiError, requireAuth } from "@/lib/http/request";

const schema = z.object({
  reason: z.string().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const { id } = await context.params;
    const existing = getCustomerOrderById(id, user.id);
    if (!existing) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    const body = schema.parse(await request.json().catch(() => ({})));
    const cancelled = cancelOrderByShopper({
      orderId: existing.id,
      actorUserId: user.id,
      reason: body.reason,
    });
    return NextResponse.json({ ok: true, order: cancelled });
  } catch (err) {
    return handleApiError(err);
  }
}
