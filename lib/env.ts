import crypto from "node:crypto";
import { z } from "zod";

const KNOWN_BAD_AUTH_SECRETS = new Set([
  "change-me-to-a-long-random-32-plus-char-secret",
  "drip4-dev-local-session-secret-change-in-prod",
  "changeme",
  "secret",
]);

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional().default("development"),
  APP_ENV: z.enum(["development", "test", "staging", "production"]).optional(),
  DATABASE_PATH: z.string().optional(),
  UPLOAD_DIR: z.string().optional(),
  TRUST_PROXY: z.enum(["true", "false"]).optional(),
  AUTH_SECRET: z.string().optional(),
  NEXT_PUBLIC_SITE_URL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
  SSLCOMMERZ_WEBHOOK_SECRET: z.string().optional(),
});

function resolveEffectiveSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const vercelHost =
    env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercelHost) {
    const normalized = /^https?:\/\//i.test(vercelHost)
      ? vercelHost
      : `https://${vercelHost}`;
    return normalized.replace(/\/$/, "");
  }
  return "";
}

// Process-ephemeral secret used ONLY in non-production dev/unit-test environments when AUTH_SECRET is unset
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString("hex");

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" && process.env.APP_ENV !== "test";
}

export function isTestRuntime(): boolean {
  return process.env.NODE_ENV === "test" || process.env.APP_ENV === "test" || Boolean(process.env.VITEST);
}

export function isWeakOrExampleAuthSecret(value: string | undefined | null): boolean {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  if (KNOWN_BAD_AUTH_SECRETS.has(lower)) return true;
  if (
    lower.includes("change-me") ||
    lower.includes("changeme") ||
    lower.includes("replace-with") ||
    lower.includes("your-secret") ||
    lower.includes("example-secret")
  ) {
    return true;
  }
  return false;
}

export function isUnsafeProductionSiteUrl(value: string | undefined | null): boolean {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return true;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return true;
  }
  if (parsed.protocol !== "https:") return true;
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")) {
    return true;
  }
  return false;
}

export function validateRuntimeEnv(env: NodeJS.ProcessEnv = process.env): void {
  const parsed = baseEnvSchema.safeParse(env);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid environment configuration (${first?.path.join(".") || "env"}): ${first?.message || "validation failed"}`,
    );
  }

  const isProd = parsed.data.NODE_ENV === "production";
  const isAppTest = parsed.data.APP_ENV === "test";

  if (isProd) {
    if (isWeakOrExampleAuthSecret(parsed.data.AUTH_SECRET)) {
      throw new Error(
        "Invalid environment configuration: AUTH_SECRET must be set to a unique random string of at least 32 characters in production.",
      );
    }

    if (!isAppTest && isUnsafeProductionSiteUrl(resolveEffectiveSiteUrl(env))) {
      throw new Error(
        "Invalid environment configuration: NEXT_PUBLIC_SITE_URL must be a non-localhost https:// URL in production (set APP_ENV=test for local E2E runs).",
      );
    }
  }
}

export function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (isWeakOrExampleAuthSecret(configured)) {
      throw new Error(
        "AUTH_SECRET must be configured with at least 32 non-placeholder characters in production.",
      );
    }
    return configured!;
  }
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_DEV_SECRET;
}

export function getSiteUrl(): string {
  return resolveEffectiveSiteUrl(process.env) || "http://localhost:3000";
}

/**
 * The request header in which this host itself writes the shopper's network address.
 * Null when there is none: a caller can put anything in every other header.
 */
export function getAddressHeader(): string | null {
  if (process.env.VERCEL) return "x-vercel-forwarded-for";
  return process.env.TRUST_PROXY === "true" ? "x-forwarded-for" : null;
}
