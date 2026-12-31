import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";
import { createReturnRequest } from "@/lib/domain/returns-service";
import { takeLimit } from "@/lib/http/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http/request";

const guestReturnSchema = z.object({
  key: z.string().min(16),
  type: z.enum(["return", "exchange"]),
  reason: z.string().min(5, "Please explain the reason for your request.").max(500),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
        exchangeSize: z.string().max(20).optional(),
      }),
    )
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    assertSameOrigin(request);
    await takeLimit(request, "form", "return");

    const { orderNumber } = await context.params;
    const body = guestReturnSchema.parse(await request.json());
    const order = getOrderByNumberAndAccessKey(orderNumber, body.key);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const created = createReturnRequest({
      orderId: order.id,
      userId: order.userId,
      customerEmail: order.customerEmail,
      type: body.type,
      reason: body.reason,
      items: body.items,
      allowGuest: true,
    });

    return NextResponse.json({ returnRequest: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
