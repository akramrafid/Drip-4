import crypto from "node:crypto";
import { getDb } from "@/db";
import { auditLogs, type UserRole } from "@/db/schema";

const REDACT_KEYS = /password|secret|token|cvv|card|authorization|key/i;

export function redactSensitiveData(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactSensitiveData);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.test(k) ? "[REDACTED]" : redactSensitiveData(v);
    }
    return out;
  }
  return value;
}

export function recordAuditLog(input: {
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: UserRole | string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): void {
  const db = getDb();
  db.insert(auditLogs)
    .values({
      id: crypto.randomUUID(),
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary,
      metadataJson: input.metadata
        ? JSON.stringify(redactSensitiveData(input.metadata))
        : null,
      ipAddress: input.ipAddress ?? null,
      createdAt: new Date().toISOString(),
    })
    .run();
}
