import crypto from "node:crypto";
import { and, asc, desc, eq, lt, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { notificationLogs, notificationTemplates } from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";

const SENSITIVE_EVENT_KEYS = new Set([
  "password_reset",
  "otp_code",
  "login_code",
  "cod_otp",
]);

const REDACTED_PREVIEW = "[Redacted sensitive security notification]";

// Basic GSM-7 character set (characters outside this trigger UCS-2 / 70-char SMS limit)
const GSM7_REGEX =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function analyzeSmsLength(text: string): {
  length: number;
  encoding: "gsm7" | "ucs2";
  singleLimit: number;
  multiLimit: number;
  segments: number;
  exceedsSingleSegment: boolean;
  warning: string | null;
} {
  const isGsm = GSM7_REGEX.test(text);
  const singleLimit = isGsm ? 160 : 70;
  const multiLimit = isGsm ? 153 : 67;
  const length = text.length;
  const segments =
    length === 0 ? 0 : length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  const exceedsSingleSegment = segments > 1;
  const warning = exceedsSingleSegment
    ? isGsm
      ? `This SMS is ${length} characters (${segments} SMS segments; single GSM-7 SMS limit is 160).`
      : `This SMS uses Unicode/Bangla or special signs (like ৳) and is ${length} characters (${segments} SMS segments; single Unicode SMS limit is 70). Use "Tk" instead of "৳" to save SMS credits.`
    : !isGsm && length > 0
      ? `Contains Unicode/Bangla or special signs (limit is 70 chars per SMS instead of 160).`
      : null;

  return {
    length,
    encoding: isGsm ? "gsm7" : "ucs2",
    singleLimit,
    multiLimit,
    segments,
    exceedsSingleSegment,
    warning,
  };
}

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
    .orderBy(asc(notificationTemplates.channel), asc(notificationTemplates.eventKey))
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
      nextRetryAt: notificationLogs.nextRetryAt,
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

  const normalizedPhone = normalizeBangladeshPhone(params.recipient) ?? params.recipient.trim();
  const smsUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (!smsUrl) {
    if (params.sensitive && process.env.NODE_ENV === "development") {
      console.info(`[DRIP4 Dev SMS] To: ${normalizedPhone} | ${params.body}`);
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
      body: JSON.stringify({ to: normalizedPhone, message: params.body }),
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
 * schedules automatic retry on failure (up to 3 total attempts),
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
  const channel = params.channel ?? "email";
  const recipient =
    channel === "sms"
      ? (normalizeBangladeshPhone(params.recipient) ?? params.recipient.trim())
      : params.recipient.trim();

  if (!recipient) {
    return { skipped: true, log: null };
  }

  const db = getDb();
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
    recipient,
    subject,
    body,
    sensitive,
    forceFailForTest: params.forceFailForTest,
  });

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const nextRetryAt =
    delivery.status === "failed" && !sensitive
      ? new Date(nowDate.getTime() + 5 * 60 * 1000).toISOString()
      : null;
  const id = crypto.randomUUID();

  db.insert(notificationLogs)
    .values({
      id,
      eventKey: params.eventKey,
      channel,
      recipient,
      subject,
      bodyPreview: sensitive ? REDACTED_PREVIEW : body.slice(0, 1200),
      variablesJson: sensitive ? null : JSON.stringify(params.variables),
      provider: delivery.provider,
      status: delivery.status,
      errorMessage: delivery.errorMessage,
      attempts: 1,
      nextRetryAt,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const log = db.select().from(notificationLogs).where(eq(notificationLogs.id, id)).get()!;
  return { skipped: false, log };
}

/**
 * Dispatches an order lifecycle notification via SMS (when phone is present)
 * and via Email (when customerEmail is non-empty).
 */
export async function sendOrderLifecycleNotification(params: {
  eventKey: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  variables: Record<string, string>;
  orderId: string;
}) {
  const results: { sms?: unknown; email?: unknown } = {};
  if (params.customerPhone?.trim()) {
    results.sms = await sendNotificationEvent({
      eventKey: params.eventKey,
      channel: "sms",
      recipient: params.customerPhone,
      variables: params.variables,
      referenceType: "order",
      referenceId: params.orderId,
    });
  }
  if (params.customerEmail?.trim()) {
    results.email = await sendNotificationEvent({
      eventKey: params.eventKey,
      channel: "email",
      recipient: params.customerEmail,
      variables: params.variables,
      referenceType: "order",
      referenceId: params.orderId,
    });
  }
  return results;
}

export async function retryNotificationLog(
  logId: string,
  options?: { forceFailForTest?: boolean; maxAttempts?: number },
) {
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
      // Fallback to stored preview only for legacy rows
    }
  }

  const delivery = await deliverViaExternalAdapter({
    channel: existing.channel,
    recipient: existing.recipient,
    subject,
    body,
    forceFailForTest: options?.forceFailForTest,
  });

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const nextAttempts = existing.attempts + 1;
  const maxAttempts = options?.maxAttempts ?? 3;
  const backoffMin = Math.min(60, 5 * Math.pow(2, nextAttempts - 1));
  const nextRetryAt =
    delivery.status === "failed" && nextAttempts < maxAttempts
      ? new Date(nowDate.getTime() + backoffMin * 60 * 1000).toISOString()
      : null;

  db.update(notificationLogs)
    .set({
      subject,
      bodyPreview: body.slice(0, 1200),
      provider: delivery.provider,
      status: delivery.status,
      errorMessage: delivery.errorMessage,
      attempts: nextAttempts,
      nextRetryAt,
      updatedAt: now,
    })
    .where(eq(notificationLogs.id, logId))
    .run();

  return db.select().from(notificationLogs).where(eq(notificationLogs.id, logId)).get()!;
}

/**
 * Task 3.10: Automatically retries failed notifications due before `now` up to `maxAttempts` (default 3).
 */
export async function retryFailedNotifications(options?: {
  now?: Date;
  maxAttempts?: number;
  forceFailForTest?: boolean;
}) {
  const db = getDb();
  const nowIso = (options?.now ?? new Date()).toISOString();
  const maxAttempts = options?.maxAttempts ?? 3;
  const dueRows = db
    .select()
    .from(notificationLogs)
    .where(
      and(
        eq(notificationLogs.status, "failed"),
        lt(notificationLogs.attempts, maxAttempts),
        lte(notificationLogs.nextRetryAt, nowIso),
      ),
    )
    .all();

  const processed: (typeof notificationLogs.$inferSelect)[] = [];
  for (const row of dueRows) {
    if (isSensitiveNotification(row.eventKey)) continue;
    const updated = await retryNotificationLog(row.id, {
      forceFailForTest: options?.forceFailForTest,
      maxAttempts,
    });
    processed.push(updated);
  }
  return processed;
}
