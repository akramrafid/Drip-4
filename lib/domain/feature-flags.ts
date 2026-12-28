import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { featureFlags } from "@/db/schema";
import { ensureSeededOnce } from "./catalog-service";

export function listFeatureFlags() {
  ensureSeededOnce();
  const db = getDb();
  return db
    .select()
    .from(featureFlags)
    .orderBy(asc(featureFlags.category), asc(featureFlags.name))
    .all();
}

export function getFeatureFlagsMap(): Record<string, boolean> {
  const flags = listFeatureFlags();
  const map: Record<string, boolean> = {};
  for (const f of flags) {
    map[f.key] = f.enabled;
  }
  return map;
}

export function isFeatureEnabled(key: string, defaultValue = true): boolean {
  ensureSeededOnce();
  const db = getDb();
  const row = db
    .select({ enabled: featureFlags.enabled })
    .from(featureFlags)
    .where(eq(featureFlags.key, key))
    .get();
  return row ? row.enabled : defaultValue;
}

export function setFeatureFlag(key: string, enabled: boolean) {
  ensureSeededOnce();
  const db = getDb();
  const existing = db
    .select()
    .from(featureFlags)
    .where(eq(featureFlags.key, key))
    .get();
  if (!existing) {
    throw new Error(`Feature flag "${key}" not found.`);
  }
  const now = new Date().toISOString();
  db.update(featureFlags)
    .set({ enabled, updatedAt: now })
    .where(eq(featureFlags.key, key))
    .run();
  return { ...existing, enabled, updatedAt: now };
}
