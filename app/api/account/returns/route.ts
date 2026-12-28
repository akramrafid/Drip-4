import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  createReturnRequest,
  listCustomerReturnRequests,
} from "@/lib/domain/returns-service";
import { assertSameOrigin, handleApiError, requireAuth } from "@/lib/http/request";

const createReturnSchema = z.object({
  orderId: z.string().min(1),
  type: z.enum(["return", "exchange"]).default("return"),
  reason: z.string().min(5, "Please describe the reason for your request.").max(600),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        quantity: z.number().int().min(1),
        exchangeSize: z.string().max(20).optional(),
      }),
    )
    .optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    const returns = listCustomerReturnRequests(user.id);
    return NextResponse.json({ returns });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const body = createReturnSchema.parse(await request.json());
    const created = createReturnRequest({
      orderId: body.orderId,
      userId: user.id,
      customerEmail: user.email,
      type: body.type,
      reason: body.reason,
      items: body.items,
    });
    return NextResponse.json({ returnRequest: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
