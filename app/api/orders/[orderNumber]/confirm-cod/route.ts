import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { issueCodOtp, verifyCodOtp } from "@/lib/domain/cod-service";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/lib/http/request";

const schema = z.object({
  key: z.string().min(16),
  action: z.enum(["send_otp", "verify_otp"]),
  code: z.string().max(12).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`cod_otp:${ip}`, 10, 60_000);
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

    if (body.action === "send_otp") {
      const issued = await issueCodOtp(order.id);
      return NextResponse.json({ ok: true, expiresAt: issued.expiresAt });
    }

    if (!body.code?.trim()) {
      return NextResponse.json({ error: "Enter the 6-digit SMS code." }, { status: 400 });
    }
    const result = verifyCodOtp({ orderId: order.id, code: body.code });
    return NextResponse.json({ ok: true, status: result.order.status });
  } catch (err) {
    return handleApiError(err);
  }
}
