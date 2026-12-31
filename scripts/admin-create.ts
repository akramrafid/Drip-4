import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, runMigrations } from "@/db";
import { rateLimits, sessions, users } from "@/db/schema";
import { FORBIDDEN_DEFAULT_PASSWORD, signInCodeKey } from "@/lib/domain/auth";
import { hashPassword } from "@/lib/domain/password";

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function main() {
  const email = (parseArg("--email") ?? process.env.SEED_OWNER_EMAIL ?? "").trim().toLowerCase();
  const password = (parseArg("--password") ?? process.env.SEED_OWNER_PASSWORD ?? "").trim();
  const fullName = (parseArg("--name") ?? "DRIP 4 Owner").trim();
  const noForceChange = process.argv.includes("--no-force-change");

  if (!email || !email.includes("@")) {
    console.error("Usage: npm run admin:create -- --email owner@domain.com --password <12+ chars>");
    console.error("Or set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD in your environment.");
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("Error: Owner password must be at least 12 characters.");
    process.exit(1);
  }
  if (password === FORBIDDEN_DEFAULT_PASSWORD) {
    console.error("Error: The old default password is forbidden. Pick a unique password.");
    process.exit(1);
  }

  const db = getDb();
  runMigrations(db);
  const now = new Date().toISOString();
  const existing = db.select().from(users).where(eq(users.email, email)).get();

  if (existing) {
    db.update(users)
      .set({
        passwordHash: hashPassword(password),
        role: "owner",
        isActive: true,
        mustChangePassword: !noForceChange,
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(users.id, existing.id))
      .run();
    db.delete(sessions).where(eq(sessions.userId, existing.id)).run();
    db.delete(rateLimits).where(eq(rateLimits.key, signInCodeKey(existing.id))).run();
    console.log(
      `Reset owner account ${email} (sessions revoked, mustChangePassword=${!noForceChange}).`,
    );
  } else {
    db.insert(users)
      .values({
        id: crypto.randomUUID(),
        email,
        passwordHash: hashPassword(password),
        fullName,
        phone: null,
        role: "owner",
        isActive: true,
        mustChangePassword: !noForceChange,
        failedLogins: 0,
        lockedUntil: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    console.log(`Created owner account ${email} (mustChangePassword=${!noForceChange}).`);
  }
}

main();
