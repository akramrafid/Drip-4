import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getCourierProviderReadiness } from "@/lib/adapters/couriers";
import { getNotificationProviderStatus } from "@/lib/adapters/notifications";
import { getPaymentGatewayReadiness } from "@/lib/adapters/payments";
import { recordAuditLog } from "@/lib/domain/audit";
import { listFeatureFlags, setFeatureFlag } from "@/lib/domain/feature-flags";
import {
  API_KEY_SCOPES,
  assertSafeWebhookUrl,
  createApiKey,
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  dispatchOutboundWebhook,
  listApiKeys,
  listWebhookDeliveries,
  listWebhookEndpoints,
  retryWebhookDelivery,
  revokeApiKey,
  toggleWebhookEndpoint,
  WEBHOOK_EVENT_TYPES,
} from "@/lib/domain/integrations-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_api_key"),
    name: z.string().min(2).max(80),
    scopes: z.array(z.enum(API_KEY_SCOPES)).min(1),
  }),
  z.object({
    action: z.literal("create_webhook"),
    name: z.string().min(2).max(80),
    url: z.string().url(),
    events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1),
  }),
  z.object({
    action: z.literal("test_webhook"),
    eventType: z.enum(WEBHOOK_EVENT_TYPES).default("order.created"),
  }),
  z.object({
    action: z.literal("retry_delivery"),
    deliveryId: z.string().min(1),
  }),
]);

const patchSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("feature_flag"),
    key: z.string().min(1),
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal("webhook"),
    id: z.string().min(1),
    isActive: z.boolean(),
  }),
]);

const deleteSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("api_key"), id: z.string().min(1) }),
  z.object({ kind: z.literal("webhook"), id: z.string().min(1) }),
]);

export async function GET() {
  await connection();
  try {
    await requirePermission("integrations:manage");
    return NextResponse.json({
      apiKeys: listApiKeys(),
      webhooks: listWebhookEndpoints(),
      deliveries: listWebhookDeliveries(40),
      featureFlags: listFeatureFlags(),
      readiness: {
        couriers: getCourierProviderReadiness(),
        payments: getPaymentGatewayReadiness(),
        notifications: getNotificationProviderStatus(),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("integrations:manage");
    const body = postSchema.parse(await request.json());

    if (body.action === "create_api_key") {
      const created = createApiKey({
        name: body.name,
        scopes: body.scopes,
        createdByUserId: actor.id,
      });
      recordAuditLog({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "api_key.created",
        entityType: "api_key",
        entityId: created.id,
        summary: `Created API key "${created.name}" (${created.keyPrefix}…)`,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json({ apiKey: created }, { status: 201 });
    }

    if (body.action === "create_webhook") {
      await assertSafeWebhookUrl(body.url);
      const created = createWebhookEndpoint({
        name: body.name,
        url: body.url,
        events: body.events,
      });
      recordAuditLog({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "webhook.created",
        entityType: "webhook_endpoint",
        entityId: created.id,
        summary: `Created webhook endpoint "${created.name}" (${created.url})`,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json({ webhook: created }, { status: 201 });
    }

    if (body.action === "test_webhook") {
      const deliveries = await dispatchOutboundWebhook(body.eventType, {
        test: true,
        triggeredBy: actor.email,
        store: "DRIP 4",
      });
      return NextResponse.json({ deliveries });
    }

    const retried = await retryWebhookDelivery(body.deliveryId);
    return NextResponse.json({ delivery: retried });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("integrations:manage");
    const body = patchSchema.parse(await request.json());

    if (body.kind === "feature_flag") {
      const flag = setFeatureFlag(body.key, body.enabled);
      recordAuditLog({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "feature_flag.toggled",
        entityType: "feature_flag",
        entityId: flag.key,
        summary: `Set feature flag "${flag.key}" = ${flag.enabled}`,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json({ flag });
    }

    toggleWebhookEndpoint(body.id, body.isActive);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("integrations:manage");
    const body = deleteSchema.parse(await request.json());

    if (body.kind === "api_key") {
      revokeApiKey(body.id);
      recordAuditLog({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "api_key.revoked",
        entityType: "api_key",
        entityId: body.id,
        summary: `Revoked API key ${body.id}`,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json({ ok: true });
    }

    deleteWebhookEndpoint(body.id);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "webhook.deleted",
      entityType: "webhook_endpoint",
      entityId: body.id,
      summary: `Deleted webhook endpoint ${body.id}`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
