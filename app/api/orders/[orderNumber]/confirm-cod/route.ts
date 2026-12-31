import { NextResponse } from "next/server";
import { z } from "zod";
import { limitText } from "@/lib/copy/limits";
import { AuthError, checkRateLimit, getLimit } from "@/lib/domain/auth";
import { CodError, issueCodOtp, verifyCodOtp } from "@/lib/domain/cod-service";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";
import { takeLimit } from "@/lib/http/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http/request";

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
    await takeLimit(request, "track", "confirm_cod");

    const { orderNumber } = await context.params;
    const body = schema.parse(await request.json());
    const order = getOrderByNumberAndAccessKey(orderNumber, body.key);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (body.action === "send_otp") {
      const giveBack = await takeLimit(request, "code", "cod_code", order.customerPhone);
      const issued = await issueCodOtp(order.id).catch((err: unknown) => {
        // Refused before a new code was saved. After that it counts, because a new code gives new tries.
        if (err instanceof CodError) giveBack();
        throw err;
      });
      return NextResponse.json({ ok: true, expiresAt: issued.expiresAt });
    }

    if (!body.code?.trim()) {
      return NextResponse.json({ error: "Enter the 6-digit SMS code." }, { status: 400 });
    }
    const tries = checkRateLimit(
      // The end time is different for every code, so a new code gives new tries.
      `cod_code_try:${order.id}:${order.codOtpExpiresAt}`,
      getLimit("limit_signin_tries"),
      getLimit("limit_signin_wait_minutes") * 60_000,
    );
    if (!tries.allowed) throw new AuthError(limitText("wrongCode", tries.retryAfterSec), 429);
    const result = verifyCodOtp({ orderId: order.id, code: body.code });
    return NextResponse.json({ ok: true, status: result.order.status });
  } catch (err) {
    return handleApiError(err);
  }
}
