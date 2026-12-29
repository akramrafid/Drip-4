import { NextResponse } from "next/server";
import { checkSteadfastStatus } from "@/lib/adapters/couriers";
import { getOrderDetailById } from "@/lib/domain/orders-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    await requirePermission("orders:write");
    const { id } = await context.params;
    const statusResult = await checkSteadfastStatus({ orderId: id });
    const order = getOrderDetailById(id);
    return NextResponse.json({ statusResult, order });
  } catch (err) {
    return handleApiError(err);
  }
}
