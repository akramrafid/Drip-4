import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { redirects } from "@/db/schema";

export function normalizeRedirectPath(raw: string): string {
  let clean = raw.trim();
  if (!clean.startsWith("/")) clean = `/${clean}`;
  clean = clean.replace(/\/+/g, "/");
  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

export function findRedirectForPath(
  pathname: string,
): { toPath: string; statusCode: number } | null {
  const normalized = normalizeRedirectPath(pathname);
  try {
    const db = getDb();
    const row = db
      .select({ toPath: redirects.toPath, statusCode: redirects.statusCode })
      .from(redirects)
      .where(eq(redirects.fromPath, normalized))
      .get();
    if (!row) return null;
    if (normalizeRedirectPath(row.toPath) === normalized) return null;
    return row;
  } catch {
    return null;
  }
}

/**
 * Records a permanent redirect (default 308) when a product, category, or CMS page slug changes.
 * Collapses redirect chains (A -> B then B -> C becomes A -> C) and removes reverse loops.
 */
export function recordSlugRedirect(
  fromPath: string,
  toPath: string,
  statusCode = 308,
): void {
  const from = normalizeRedirectPath(fromPath);
  const to = normalizeRedirectPath(toPath);
  if (!from || !to || from === to) return;

  const db = getDb();
  const now = new Date().toISOString();

  // Remove any reverse redirect that would cause a loop (to -> from)
  db.delete(redirects).where(eq(redirects.fromPath, to)).run();

  // Collapse existing redirects whose target was `from` so they jump directly to `to`
  db.update(redirects).set({ toPath: to }).where(eq(redirects.toPath, from)).run();

  const existing = db
    .select({ id: redirects.id })
    .from(redirects)
    .where(eq(redirects.fromPath, from))
    .get();

  if (existing) {
    db.update(redirects)
      .set({ toPath: to, statusCode })
      .where(eq(redirects.id, existing.id))
      .run();
  } else {
    db.insert(redirects)
      .values({
        id: crypto.randomUUID(),
        fromPath: from,
        toPath: to,
        statusCode,
        createdAt: now,
      })
      .run();
  }
}
