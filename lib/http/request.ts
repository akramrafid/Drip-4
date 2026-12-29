import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  assertPermission,
  AuthError,
  getSessionUserByToken,
  GUEST_CART_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type AuthUser,
} from "@/lib/domain/auth";
import { CodError } from "@/lib/domain/cod-service";
import { InventoryError } from "@/lib/domain/inventory";
import { IntegrationError } from "@/lib/domain/integrations-service";
import { OrderError } from "@/lib/domain/orders-service";
import { PaymentError } from "@/lib/adapters/payments";
import { PromotionError } from "@/lib/domain/promotions-service";
import { ReviewError } from "@/lib/domain/reviews-service";
import type { Permission } from "@/lib/domain/rbac";
import { isProductionRuntime, isTrustProxyEnabled } from "@/lib/env";

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionUserByToken(raw);
}

export async function getGuestCartToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(GUEST_CART_COOKIE_NAME)?.value ?? null;
}

export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Please sign in to continue.", 401);
  }
  return user;
}

export async function requirePermission(permission: Permission): Promise<AuthUser> {
  const user = await getCurrentUser();
  const authorized = assertPermission(user, permission);
  if (authorized.mustChangePassword) {
    throw new AuthError("Please change your initial password before using the admin dashboard.", 403);
  }
  if (
    isProductionRuntime() &&
    (authorized.role === "owner" || authorized.role === "admin") &&
    !authorized.totpEnabled
  ) {
    throw new AuthError(
      "Two-step verification (TOTP) is required for owner and admin accounts in production.",
      403,
    );
  }
  return authorized;
}

/**
 * Only trusts proxy forwarding headers when `TRUST_PROXY=true`.
 * When trusted, reads the rightmost X-Forwarded-For entry appended by our reverse proxy
 * rather than the spoofable leftmost client value.
 */
export function getClientIp(request: Request): string {
  if (!isTrustProxyEnabled()) {
    return "direct";
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const proxyAdded = parts.at(-1);
    if (proxyAdded) return proxyAdded;
  }
  return request.headers.get("x-real-ip")?.trim() || "direct";
}

/**
 * Lightweight CSRF protection for state-changing cookie-authenticated endpoints.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host");
  if (!host) return;
  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw new AuthError("Cross-origin request blocked.", 403);
    }
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError("Invalid Origin header.", 403);
  }
}

export function setSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: string,
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProductionRuntime(),
    path: "/",
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isProductionRuntime(),
    path: "/",
    maxAge: 0,
  });
}

export function setGuestCartCookie(response: NextResponse, guestToken: string): void {
  response.cookies.set(GUEST_CART_COOKIE_NAME, guestToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProductionRuntime(),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

function mapDatabaseConstraintError(err: unknown): { message: string; status: number } | null {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  const code =
    typeof err === "object" && err && "code" in err
      ? String((err as { code: unknown }).code)
      : "";

  if (!code.startsWith("SQLITE_CONSTRAINT") && !rawMessage.includes("UNIQUE constraint failed")) {
    return null;
  }

  if (rawMessage.includes("product_variants.sku")) {
    return { message: "This SKU is already used.", status: 409 };
  }
  if (rawMessage.includes("product_variants.product_id")) {
    return { message: "A variant with this size and colour already exists.", status: 409 };
  }
  if (rawMessage.includes("categories.slug") || rawMessage.includes("categories.name")) {
    return { message: "This category already exists.", status: 409 };
  }
  if (rawMessage.includes("products.slug")) {
    return { message: "This product URL slug is already used.", status: 409 };
  }
  if (rawMessage.includes("users.email")) {
    return { message: "An account with this email already exists.", status: 409 };
  }
  if (rawMessage.includes("coupons.code")) {
    return { message: "This coupon code already exists.", status: 409 };
  }
  if (rawMessage.includes("cms_pages.slug")) {
    return { message: "A page with this URL slug already exists.", status: 409 };
  }
  if (rawMessage.includes("gift_cards.code")) {
    return { message: "This gift card code already exists.", status: 409 };
  }
  if (rawMessage.includes("shipping_zones.code")) {
    return { message: "This shipping zone code already exists.", status: 409 };
  }
  if (rawMessage.includes("orders.payment_method_code") || rawMessage.includes("orders_payment_ref_unique")) {
    return { message: "This TrxID was already used.", status: 409 };
  }

  return { message: "Could not save because of a conflicting value.", status: 409 };
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof OrderError && err.details) {
    return NextResponse.json({ error: err.message, ...err.details }, { status: err.status });
  }
  if (
    err instanceof AuthError ||
    err instanceof CodError ||
    err instanceof IntegrationError ||
    err instanceof InventoryError ||
    err instanceof OrderError ||
    err instanceof PaymentError ||
    err instanceof PromotionError ||
    err instanceof ReviewError
  ) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err && typeof err === "object" && "issues" in err) {
    const issues = (err as { issues: { message: string; path: (string | number)[] }[] }).issues;
    const first = issues[0];
    return NextResponse.json(
      {
        error: first
          ? `${first.path.join(".") ? `${first.path.join(".")}: ` : ""}${first.message}`
          : "Validation failed.",
        issues,
      },
      { status: 400 },
    );
  }

  const mapped = mapDatabaseConstraintError(err);
  if (mapped) {
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  const errorId = crypto.randomBytes(4).toString("hex");
  console.error(`[DRIP4 API Error ${errorId}]`, err);
  return NextResponse.json(
    { error: "Something went wrong. Please try again.", errorId },
    { status: 500 },
  );
}
