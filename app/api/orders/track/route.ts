import { NextResponse } from "next/server";
import { z } from "zod";
import { trackOrderByNumberAndPhone } from "@/lib/domain/orders-service";
import { takeLimit } from "@/lib/http/rate-limit";
import { handleApiError } from "@/lib/http/request";

const trackSchema = z.object({
  orderNumber: z.string().min(4, "Enter your order number (e.g. D4-...)."),
  contact: z.string().min(4, "Enter the phone number or email used on the order."),
});

export async function POST(request: Request) {
  try {
    await takeLimit(request, "track", "track");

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
