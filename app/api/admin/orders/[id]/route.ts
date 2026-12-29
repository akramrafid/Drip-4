import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  FULFILLMENT_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from "@/db/schema";
import { getPhoneOrderHistory } from "@/lib/domain/cod-service";
import { getOrderDetailById, updateOrderAdmin } from "@/lib/domain/orders-service";
import { hasPermission } from "@/lib/domain/rbac";
import {
  assertSameOrigin,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const patchOrderSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  fulfillmentStatus: z.enum(FULFILLMENT_STATUSES).optional(),
  restockOnCancelOrRefund: z.boolean().optional(),
  note: z.string().max(600).optional(),
  noteVisibleToCustomer: z.boolean().optional(),
  shipment: z
    .object({
      courierName: z.string().min(2).max(80),
      trackingNumber: z.string().min(2).max(120),
      trackingUrl: z.string().url().or(z.literal("")).optional(),
      note: z.string().max(300).optional(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  try {
    await requirePermission("orders:read");
    const { id } = await context.params;
    const order = getOrderDetailById(id);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    const phoneHistory = getPhoneOrderHistory(order.customerPhone);
    return NextResponse.json({ order, phoneHistory });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const { id } = await context.params;
    const body = patchOrderSchema.parse(await request.json());

    if (
      (body.status === "refunded" ||
        body.paymentStatus === "refunded" ||
        body.paymentStatus === "partially_refunded") &&
      !hasPermission(actor.role, "orders:refund")
    ) {
      return NextResponse.json(
        { error: "Your role does not have permission to process refunds." },
        { status: 403 },
      );
    }

    const order = updateOrderAdmin({
      orderId: id,
      status: body.status,
      paymentStatus: body.paymentStatus,
      fulfillmentStatus: body.fulfillmentStatus,
      restockOnCancelOrRefund: body.restockOnCancelOrRefund,
      note: body.note,
      noteVisibleToCustomer: body.noteVisibleToCustomer,
      shipment: body.shipment,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
