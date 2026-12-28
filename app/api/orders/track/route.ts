import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { trackOrderByNumberAndPhone } from "@/lib/domain/orders-service";
import { getClientIp, handleApiError } from "@/lib/http/request";

const trackSchema = z.object({
  orderNumber: z.string().min(4, "Enter your order number (e.g. D4-...)."),
  contact: z.string().min(4, "Enter the phone number or email used on the order."),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`track:${ip}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many lookup attempts. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const body = trackSchema.parse(await request.json());
    const order = trackOrderByNumberAndPhone(body.orderNumber, body.contact);
    if (!order) {
      return NextResponse.json(
        { error: "No matching order found. Check your order number and phone/email." },
        { status: 404 },
      );
    }
    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
