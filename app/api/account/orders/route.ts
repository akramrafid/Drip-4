import { connection, NextResponse } from "next/server";
import { getCustomerOrderById, listCustomerOrders } from "@/lib/domain/orders-service";
import { handleApiError, requireAuth } from "@/lib/http/request";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get("id");
    if (orderId) {
      const order = getCustomerOrderById(orderId, user.id);
      if (!order) {
        return NextResponse.json({ error: "Order not found." }, { status: 404 });
      }
      return NextResponse.json({ order });
    }
    const orders = listCustomerOrders(user.id);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}
