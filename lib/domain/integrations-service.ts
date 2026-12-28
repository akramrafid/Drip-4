import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { apiKeys, webhookDeliveries, webhookEndpoints } from "@/db/schema";
import { AuthError } from "./auth";
import { isFeatureEnabled } from "./feature-flags";

export const API_KEY_SCOPES = [
  "products:read",
  "products:write",
  "orders:read",
  "orders:write",
  "inventory:read",
  "inventory:write",
] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const WEBHOOK_EVENT_TYPES = [
  "order.created",
  "order.updated",
  "order.refunded",
  "return.requested",
  "product.updated",
  "inventory.low_stock",
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

function hashApiKey(rawKey: string): string {
  const secret = process.env.AUTH_SECRET || "drip4-dev-local-session-secret-change-in-prod";
  return crypto.createHmac("sha256", secret).update(rawKey, "utf8").digest("hex");
}

export function listApiKeys() {
  const db = getDb();
  return db
    .select()
    .from(apiKeys)
    .orderBy(desc(apiKeys.createdAt))
    .all()
    .map((k) => {
      let scopes: string[] = [];
      try {
        scopes = JSON.parse(k.scopesJson);
      } catch {
        scopes = [];
      }
      return {
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes,
        isActive: k.isActive,
        lastUsedAt: k.lastUsedAt,
        createdAt: k.createdAt,
        revokedAt: k.revokedAt,
      };
    });
}

export function createApiKey(input: {
  name: string;
  scopes: ApiKeyScope[];
  createdByUserId: string;
}) {
  const db = getDb();
  const rawSecret = crypto.randomBytes(24).toString("hex");
  const rawKey = `d4_live_${rawSecret}`;
  const keyPrefix = rawKey.slice(0, 14);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.insert(apiKeys)
    .values({
      id,
      name: input.name.trim(),
      keyPrefix,
      keyHash: hashApiKey(rawKey),
      scopesJson: JSON.stringify(input.scopes),
      isActive: true,
      lastUsedAt: null,
      createdByUserId: input.createdByUserId,
      createdAt: now,
      revokedAt: null,
    })
    .run();

  return {
    id,
    name: input.name.trim(),
    keyPrefix,
    rawKey, // Shown once on creation
    scopes: input.scopes,
    createdAt: now,
  };
}

export function revokeApiKey(id: string) {
  const db = getDb();
  const existing = db.select().from(apiKeys).where(eq(apiKeys.id, id)).get();
  if (!existing) throw new Error("API key not found.");
  const now = new Date().toISOString();
  db.update(apiKeys)
    .set({ isActive: false, revokedAt: now })
    .where(eq(apiKeys.id, id))
    .run();
}

export function authenticateApiKeyHeader(
  authHeader: string | null | undefined,
  requiredScope: ApiKeyScope,
): { keyId: string; name: string; scopes: string[] } {
  if (!isFeatureEnabled("public_api_v1_enabled", true)) {
    throw new AuthError("Public API v1 is currently disabled.", 503);
  }
  const token = authHeader?.replace(/^Bearer\s+/i, "").trim();
  if (!token || !token.startsWith("d4_live_")) {
    throw new AuthError("Missing or invalid Bearer API key.", 401);
  }
  const db = getDb();
  const row = db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashApiKey(token)))
    .get();
  if (!row || !row.isActive || row.revokedAt) {
    throw new AuthError("API key is invalid or revoked.", 401);
  }
  let scopes: string[] = [];
  try {
    scopes = JSON.parse(row.scopesJson);
  } catch {
    scopes = [];
  }
  if (!scopes.includes(requiredScope)) {
    throw new AuthError(`API key lacks required scope "${requiredScope}".`, 403);
  }
  db.update(apiKeys)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(apiKeys.id, row.id))
    .run();
  return { keyId: row.id, name: row.name, scopes };
}

// --- Outbound Signed Webhooks ---

export function signOutboundWebhookPayload(rawBody: string, secret: string): string {
  return `sha256=${crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

export function verifyOutboundWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
): boolean {
  const expected = signOutboundWebhookPayload(rawBody, secret);
  const a = Buffer.from(signatureHeader.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function listWebhookEndpoints() {
  const db = getDb();
  return db
    .select()
    .from(webhookEndpoints)
    .orderBy(desc(webhookEndpoints.createdAt))
    .all()
    .map((ep) => {
      let events: string[] = [];
      try {
        events = JSON.parse(ep.eventsJson);
      } catch {
        events = [];
      }
      return {
        id: ep.id,
        name: ep.name,
        url: ep.url,
        secretPreview: `${ep.secret.slice(0, 8)}••••`,
        events,
        isActive: ep.isActive,
        createdAt: ep.createdAt,
      };
    });
}

export function createWebhookEndpoint(input: {
  name: string;
  url: string;
  events: WebhookEventType[];
  secret?: string;
}) {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.url.trim());
  } catch {
    throw new Error("Enter a valid webhook URL (https://…).");
  }
  if (!["https:", "http:"].includes(parsedUrl.protocol)) {
    throw new Error("Webhook URL must use http or https.");
  }

  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const secret = input.secret?.trim() || `whsec_${crypto.randomBytes(20).toString("hex")}`;

  db.insert(webhookEndpoints)
    .values({
      id,
      name: input.name.trim(),
      url: parsedUrl.toString(),
      secret,
      eventsJson: JSON.stringify(input.events),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    id,
    name: input.name.trim(),
    url: parsedUrl.toString(),
    secret, // Shown once on creation
    events: input.events,
    isActive: true,
    createdAt: now,
  };
}

export function toggleWebhookEndpoint(id: string, isActive: boolean) {
  const db = getDb();
  db.update(webhookEndpoints)
    .set({ isActive, updatedAt: new Date().toISOString() })
    .where(eq(webhookEndpoints.id, id))
    .run();
}

export function deleteWebhookEndpoint(id: string) {
  const db = getDb();
  db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, id)).run();
}

export function listWebhookDeliveries(limit = 50) {
  const db = getDb();
  const endpoints = db.select().from(webhookEndpoints).all();
  const epMap = new Map(endpoints.map((e) => [e.id, e]));
  return db
    .select()
    .from(webhookDeliveries)
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(limit)
    .all()
    .map((d) => ({
      ...d,
      endpointName: epMap.get(d.endpointId)?.name ?? "Deleted endpoint",
      endpointUrl: epMap.get(d.endpointId)?.url ?? "",
    }));
}

async function deliverSingleWebhook(params: {
  url: string;
  eventType: string;
  deliveryId: string;
  rawBody: string;
  signature: string;
  transport?: (url: string, init: RequestInit) => Promise<{ status: number; body: string }>;
}): Promise<{ ok: boolean; status: number | null; body: string }> {
  try {
    const init: RequestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Drip4-Event": params.eventType,
        "X-Drip4-Delivery-Id": params.deliveryId,
        "X-Drip4-Signature": params.signature,
      },
      body: params.rawBody,
      signal: AbortSignal.timeout(5000),
    };
    if (params.transport) {
      const res = await params.transport(params.url, init);
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        body: res.body.slice(0, 500),
      };
    }
    const res = await fetch(params.url, init);
    const text = await res.text().catch(() => "");
    return { ok: res.ok, status: res.status, body: text.slice(0, 500) };
  } catch (err) {
    return {
      ok: false,
      status: null,
      body: err instanceof Error ? err.message : "Network delivery error",
    };
  }
}

export async function dispatchOutboundWebhook(
  eventType: WebhookEventType,
  data: Record<string, unknown>,
  options?: {
    transport?: (url: string, init: RequestInit) => Promise<{ status: number; body: string }>;
  },
) {
  if (!isFeatureEnabled("outbound_webhooks_enabled", true)) return [];
  const db = getDb();
  const activeEndpoints = db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.isActive, true))
    .all();

  const matching = activeEndpoints.filter((ep) => {
    try {
      const events = JSON.parse(ep.eventsJson) as string[];
      return events.includes(eventType) || events.includes("*");
    } catch {
      return false;
    }
  });

  const results: (typeof webhookDeliveries.$inferSelect)[] = [];
  for (const ep of matching) {
    const deliveryId = crypto.randomUUID();
    const now = new Date().toISOString();
    const envelope = {
      id: deliveryId,
      event: eventType,
      timestamp: now,
      data,
    };
    const rawBody = JSON.stringify(envelope);
    const signature = signOutboundWebhookPayload(rawBody, ep.secret);

    const attempt = await deliverSingleWebhook({
      url: ep.url,
      eventType,
      deliveryId,
      rawBody,
      signature,
      transport: options?.transport,
    });

    const nextRetryAt = attempt.ok
      ? null
      : new Date(Date.now() + 5 * 60 * 1000).toISOString();

    db.insert(webhookDeliveries)
      .values({
        id: deliveryId,
        endpointId: ep.id,
        eventType,
        payloadJson: rawBody,
        signature,
        responseStatus: attempt.status,
        responseBody: attempt.body,
        attempts: 1,
        status: attempt.ok ? "delivered" : "failed",
        nextRetryAt,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const row = db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.id, deliveryId))
      .get()!;
    results.push(row);
  }
  return results;
}

export async function retryWebhookDelivery(
  deliveryId: string,
  options?: {
    transport?: (url: string, init: RequestInit) => Promise<{ status: number; body: string }>;
  },
) {
  const db = getDb();
  const delivery = db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.id, deliveryId))
    .get();
  if (!delivery) throw new Error("Webhook delivery not found.");
  const endpoint = db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.id, delivery.endpointId))
    .get();
  if (!endpoint) throw new Error("Webhook endpoint no longer exists.");

  const attempt = await deliverSingleWebhook({
    url: endpoint.url,
    eventType: delivery.eventType,
    deliveryId: delivery.id,
    rawBody: delivery.payloadJson,
    signature: delivery.signature,
    transport: options?.transport,
  });

  const nextAttempts = delivery.attempts + 1;
  const backoffMin = Math.min(60, 5 * Math.pow(2, nextAttempts - 1));
  const now = new Date().toISOString();

  db.update(webhookDeliveries)
    .set({
      responseStatus: attempt.status,
      responseBody: attempt.body,
      attempts: nextAttempts,
      status: attempt.ok ? "delivered" : "failed",
      nextRetryAt: attempt.ok
        ? null
        : new Date(Date.now() + backoffMin * 60 * 1000).toISOString(),
      updatedAt: now,
    })
    .where(eq(webhookDeliveries.id, delivery.id))
    .run();

  return db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.id, delivery.id))
    .get()!;
}
