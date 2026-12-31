import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cancelOrderByShopper,
  getOrderByNumberAndAccessKey,
} from "@/lib/domain/orders-service";
import { takeLimit } from "@/lib/http/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http/request";

const schema = z.object({
  key: z.string().min(16),
  reason: z.string().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "track", "cancel");

    const { orderNumber } = await context.params;
    const body = schema.parse(await request.json());
    const order = getOrderByNumberAndAccessKey(orderNumber, body.key);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const cancelled = cancelOrderByShopper({
      orderId: order.id,
      actorUserId: order.userId,
      reason: body.reason,
    });
    return NextResponse.json({ ok: true, order: cancelled });
  } catch (err) {
    return handleApiError(err);
  }
}
