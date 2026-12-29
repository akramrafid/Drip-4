import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyManualPaymentAdmin } from "@/lib/domain/orders-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

const verifySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().max(400).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const { id } = await context.params;
    const body = verifySchema.parse(await request.json());

    const order = verifyManualPaymentAdmin({
      orderId: id,
      decision: body.decision,
      note: body.note,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
