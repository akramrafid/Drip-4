import { NextResponse } from "next/server";
import { confirmCodOrder } from "@/lib/domain/cod-service";
import { getOrderDetailById } from "@/lib/domain/orders-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const { id } = await context.params;

    confirmCodOrder({
      orderId: id,
      confirmedBy: `staff:${actor.email}`,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    const order = getOrderDetailById(id);
    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
