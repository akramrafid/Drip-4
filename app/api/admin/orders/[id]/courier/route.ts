import { NextResponse } from "next/server";
import { z } from "zod";
import { COURIER_PROVIDERS, dispatchCourierShipment } from "@/lib/adapters/couriers";
import { getOrderDetailById } from "@/lib/domain/orders-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

const courierSchema = z.object({
  provider: z.enum(COURIER_PROVIDERS),
  customCourierName: z.string().max(80).optional(),
  manualTrackingNumber: z.string().max(120).optional(),
  mode: z.enum(["auto", "sandbox", "live"]).optional(),
  note: z.string().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const { id } = await context.params;
    const body = courierSchema.parse(await request.json());

    const result = await dispatchCourierShipment({
      orderId: id,
      provider: body.provider,
      customCourierName: body.customCourierName,
      manualTrackingNumber: body.manualTrackingNumber,
      mode: body.mode,
      note: body.note,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    if (result.simulated) {
      return NextResponse.json(
        {
          simulated: true,
          dispatchMode: result.dispatchMode,
          preview: result.preview,
          shipment: null,
          order: getOrderDetailById(id),
        },
        { status: 200 },
      );
    }

    return NextResponse.json(
      {
        simulated: false,
        shipment: result.shipment,
        dispatchMode: result.dispatchMode,
        needsChecking: result.needsChecking,
        order: getOrderDetailById(id),
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
