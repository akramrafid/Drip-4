import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationLogs, notificationTemplates } from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";

export function renderTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    return variables[key] ?? "";
  });
}

export function getNotificationProviderStatus() {
  return {
    emailProvider: process.env.RESEND_API_KEY?.trim() ? "resend" : "local_log",
    emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    smsProvider: process.env.SMS_WEBHOOK_URL?.trim() ? "webhook_sms" : "local_log",
    smsConfigured: Boolean(process.env.SMS_WEBHOOK_URL?.trim()),
  };
}

export function listNotificationTemplates() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(notificationTemplates)
    .orderBy(asc(notificationTemplates.eventKey))
    .all();
}

export function updateNotificationTemplate(
  id: string,
  patch: { name?: string; subject?: string; bodyTemplate?: string; isEnabled?: boolean },
) {
  const db = getDb();
  const existing = db
    .select()
    .from(notificationTemplates)
    .where(eq(notificationTemplates.id, id))
    .get();
  if (!existing) throw new Error("Notification template not found.");
  const now = new Date().toISOString();
  db.update(notificationTemplates)
    .set({
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      subject: patch.subject !== undefined ? patch.subject.trim() : existing.subject,
      bodyTemplate:
        patch.bodyTemplate !== undefined ? patch.bodyTemplate : existing.bodyTemplate,
      isEnabled: patch.isEnabled !== undefined ? patch.isEnabled : existing.isEnabled,
      updatedAt: now,
    })
    .where(eq(notificationTemplates.id, id))
    .run();
  return db
    .select()
    .from(notificationTemplates)
    .where(eq(notificationTemplates.id, id))
    .get()!;
}

export function listNotificationLogs(limit = 80) {
  const db = getDb();
  return db
    .select()
    .from(notificationLogs)
    .orderBy(desc(notificationLogs.createdAt))
    .limit(limit)
    .all();
}

async function deliverViaExternalAdapter(params: {
  channel: "email" | "sms";
  recipient: string;
  subject: string;
  body: string;
  forceFailForTest?: boolean;
}): Promise<{ provider: string; status: "sent" | "logged_local" | "failed"; errorMessage: string | null }> {
  if (params.forceFailForTest) {
    return {
      provider: params.channel === "email" ? "resend" : "webhook_sms",
      status: "failed",
      errorMessage: "Simulated provider failure.",
    };
  }

  if (params.channel === "email") {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return { provider: "local_log", status: "logged_local", errorMessage: null };
    }
    try {
      const from = process.env.RESEND_FROM_EMAIL?.trim() || "DRIP 4 <orders@drip4.store>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.recipient],
          subject: params.subject,
          text: params.body,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          provider: "resend",
          status: "failed",
          errorMessage: `Resend HTTP ${res.status}: ${text.slice(0, 180)}`,
        };
      }
      return { provider: "resend", status: "sent", errorMessage: null };
    } catch (err) {
      return {
        provider: "resend",
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "Email dispatch failed.",
      };
    }
  }

  const smsUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (!smsUrl) {
    return { provider: "local_log", status: "logged_local", errorMessage: null };
  }
  try {
    const token = process.env.SMS_WEBHOOK_TOKEN?.trim();
    const res = await fetch(smsUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ to: params.recipient, message: params.body }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return {
        provider: "webhook_sms",
        status: "failed",
        errorMessage: `SMS provider HTTP ${res.status}`,
      };
    }
    return { provider: "webhook_sms", status: "sent", errorMessage: null };
  } catch (err) {
    return {
      provider: "webhook_sms",
      status: "failed",
      errorMessage: err instanceof Error ? err.message : "SMS dispatch failed.",
    };
  }
}

/**
 * Renders template, persists delivery log, and attempts delivery safely without throwing
 * into critical order/checkout flows.
 */
export async function sendNotificationEvent(params: {
  eventKey: string;
  channel?: "email" | "sms";
  recipient: string;
  variables: Record<string, string>;
  referenceType?: string;
  referenceId?: string;
  forceFailForTest?: boolean;
}) {
  ensureSeededOnce();
  const db = getDb();
  const channel = params.channel ?? "email";
  const tpl = db
    .select()
    .from(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.eventKey, params.eventKey),
        eq(notificationTemplates.channel, channel),
      ),
    )
    .get();

  if (tpl && !tpl.isEnabled) {
    return { skipped: true, log: null };
  }

  const subject = tpl
    ? renderTemplate(tpl.subject, params.variables)
    : `DRIP 4 Notification: ${params.eventKey}`;
  const body = tpl
    ? renderTemplate(tpl.bodyTemplate, params.variables)
    : JSON.stringify(params.variables);

  const delivery = await deliverViaExternalAdapter({
    channel,
    recipient: params.recipient,
    subject,
    body,
    forceFailForTest: params.forceFailForTest,
  });

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.insert(notificationLogs)
    .values({
      id,
      eventKey: params.eventKey,
      channel,
      recipient: params.recipient,
      subject,
      bodyPreview: body.slice(0, 1200),
      provider: delivery.provider,
      status: delivery.status,
      errorMessage: delivery.errorMessage,
      attempts: 1,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const log = db.select().from(notificationLogs).where(eq(notificationLogs.id, id)).get()!;
  return { skipped: false, log };
}

export async function retryNotificationLog(logId: string) {
  const db = getDb();
  const existing = db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, logId))
    .get();
  if (!existing) throw new Error("Notification log not found.");

  const delivery = await deliverViaExternalAdapter({
    channel: existing.channel,
    recipient: existing.recipient,
    subject: existing.subject,
    body: existing.bodyPreview,
  });
  const now = new Date().toISOString();

  db.update(notificationLogs)
    .set({
      provider: delivery.provider,
      status: delivery.status,
      errorMessage: delivery.errorMessage,
      attempts: existing.attempts + 1,
      updatedAt: now,
    })
    .where(eq(notificationLogs.id, logId))
    .run();

  return db.select().from(notificationLogs).where(eq(notificationLogs.id, logId)).get()!;
}
