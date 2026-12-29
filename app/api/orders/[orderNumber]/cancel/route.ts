import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import {
  cancelOrderByShopper,
  getOrderByNumberAndAccessKey,
} from "@/lib/domain/orders-service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/lib/http/request";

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
    const ip = getClientIp(request);
    const rl = checkRateLimit(`guest_cancel:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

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
