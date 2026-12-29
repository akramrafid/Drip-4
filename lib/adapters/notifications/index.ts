import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationLogs, notificationTemplates } from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";

const SENSITIVE_EVENT_KEYS = new Set([
  "password_reset",
  "otp_code",
  "login_code",
  "cod_otp",
]);

const REDACTED_PREVIEW = "[Redacted sensitive security notification]";

function isSensitiveNotification(eventKey: string, variables?: Record<string, string>): boolean {
  if (SENSITIVE_EVENT_KEYS.has(eventKey.toLowerCase())) return true;
  if (variables) {
    for (const key of Object.keys(variables)) {
      if (/token|reset|secret|otp|passcode/i.test(key)) return true;
    }
  }
  return false;
}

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
    .select({
      id: notificationLogs.id,
      eventKey: notificationLogs.eventKey,
      channel: notificationLogs.channel,
      recipient: notificationLogs.recipient,
      subject: notificationLogs.subject,
      bodyPreview: notificationLogs.bodyPreview,
      provider: notificationLogs.provider,
      status: notificationLogs.status,
      errorMessage: notificationLogs.errorMessage,
      attempts: notificationLogs.attempts,
      referenceType: notificationLogs.referenceType,
      referenceId: notificationLogs.referenceId,
      createdAt: notificationLogs.createdAt,
      updatedAt: notificationLogs.updatedAt,
    })
    .from(notificationLogs)
    .orderBy(desc(notificationLogs.createdAt))
    .limit(limit)
    .all()
    .map((row) =>
      isSensitiveNotification(row.eventKey)
        ? { ...row, bodyPreview: REDACTED_PREVIEW }
        : row,
    );
}

async function deliverViaExternalAdapter(params: {
  channel: "email" | "sms";
  recipient: string;
  subject: string;
  body: string;
  sensitive?: boolean;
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
      if (params.sensitive && process.env.NODE_ENV === "development") {
        console.info(`[DRIP4 Dev Notification] To: ${params.recipient} | ${params.subject}\n${params.body}`);
      }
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
    if (params.sensitive && process.env.NODE_ENV === "development") {
      console.info(`[DRIP4 Dev SMS] To: ${params.recipient} | ${params.body}`);
    }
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
 * Renders template, persists delivery log (redacting sensitive secrets/links),
 * and attempts delivery safely without throwing into critical order/checkout flows.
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
  const sensitive = isSensitiveNotification(params.eventKey, params.variables);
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
    sensitive,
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
      bodyPreview: sensitive ? REDACTED_PREVIEW : body.slice(0, 1200),
      variablesJson: sensitive ? null : JSON.stringify(params.variables),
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
  if (isSensitiveNotification(existing.eventKey)) {
    throw new Error("Sensitive security notifications cannot be replayed from logs.");
  }

  // Re-render full message from live template + stored variables (not truncated bodyPreview)
  let subject = existing.subject;
  let body = existing.bodyPreview;
  if (existing.variablesJson) {
    try {
      const vars = JSON.parse(existing.variablesJson) as Record<string, string>;
      const tpl = db
        .select()
        .from(notificationTemplates)
        .where(
          and(
            eq(notificationTemplates.eventKey, existing.eventKey),
            eq(notificationTemplates.channel, existing.channel),
          ),
        )
        .get();
      if (tpl) {
        subject = renderTemplate(tpl.subject, vars);
        body = renderTemplate(tpl.bodyTemplate, vars);
      }
    } catch {
      // Fallback to stored preview only for legacy rows created before variablesJson existed
    }
  }

  const delivery = await deliverViaExternalAdapter({
    channel: existing.channel,
    recipient: existing.recipient,
    subject,
    body,
  });
  const now = new Date().toISOString();

  db.update(notificationLogs)
    .set({
      subject,
      bodyPreview: body.slice(0, 1200),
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
