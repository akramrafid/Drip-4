import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  getNotificationProviderStatus,
  listNotificationLogs,
  listNotificationTemplates,
  retryNotificationLog,
  sendNotificationEvent,
  updateNotificationTemplate,
} from "@/lib/adapters/notifications";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const patchTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(100).optional(),
  subject: z.string().min(2).max(200).optional(),
  bodyTemplate: z.string().min(2).max(5000).optional(),
  isEnabled: z.boolean().optional(),
});

const postActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("retry"),
    logId: z.string().min(1),
  }),
  z.object({
    action: z.literal("test"),
    eventKey: z.string().min(1),
    recipient: z.string().email(),
  }),
]);

export async function GET() {
  await connection();
  try {
    await requirePermission("settings:read");
    return NextResponse.json({
      templates: listNotificationTemplates(),
      logs: listNotificationLogs(80),
      providerStatus: getNotificationProviderStatus(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("settings:write");
    const { id, ...patch } = patchTemplateSchema.parse(await request.json());
    const template = updateNotificationTemplate(id, patch);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "notification_template.updated",
      entityType: "notification_template",
      entityId: template.id,
      summary: `Updated notification template "${template.name}"`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ template });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("settings:write");
    const body = postActionSchema.parse(await request.json());

    if (body.action === "retry") {
      const log = await retryNotificationLog(body.logId);
      return NextResponse.json({ log });
    }

    const res = await sendNotificationEvent({
      eventKey: body.eventKey,
      recipient: body.recipient,
      variables: {
        customerName: actor.fullName,
        orderNumber: "D4-TEST-0001",
        totalFormatted: "৳1,780",
        paymentMethodName: "Cash on Delivery",
        paymentStatus: "unpaid",
        courierName: "Steadfast (Sandbox)",
        trackingNumber: "SF-SBX-TEST01",
        refundAmountFormatted: "৳500",
        reason: "Admin template preview test",
        returnType: "exchange",
        returnStatus: "approved",
        resolutionNote: "Replacement size M dispatched.",
        sku: "D4-CHOC-L",
        productName: "Chocolate Hoodie",
        size: "L",
        stockQuantity: "2",
        lowStockThreshold: "4",
        trackUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/orders/track`,
        resetUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/account`,
      },
      referenceType: "test",
      referenceId: actor.id,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
