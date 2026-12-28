import { NextResponse } from "next/server";
import { z } from "zod";
import { RETURN_STATUSES } from "@/db/schema";
import { hasPermission } from "@/lib/domain/rbac";
import { updateReturnRequestAdmin } from "@/lib/domain/returns-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

const patchReturnSchema = z.object({
  status: z.enum(RETURN_STATUSES),
  resolutionNote: z.string().max(600).nullable().optional(),
  issueRefundMinor: z.number().int().min(0).optional(),
  restockItems: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const { id } = await context.params;
    const body = patchReturnSchema.parse(await request.json());

    if (body.issueRefundMinor && body.issueRefundMinor > 0 && !hasPermission(actor.role, "orders:refund")) {
      return NextResponse.json(
        { error: "Your role does not have permission to issue refunds." },
        { status: 403 },
      );
    }

    const updated = updateReturnRequestAdmin({
      returnId: id,
      status: body.status,
      resolutionNote: body.resolutionNote,
      issueRefundMinor: body.issueRefundMinor,
      restockItems: body.restockItems,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });

    return NextResponse.json({ returnRequest: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
