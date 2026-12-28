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
import { InventoryError } from "@/lib/domain/inventory";
import { OrderError } from "@/lib/domain/orders-service";
import { PaymentError } from "@/lib/adapters/payments";
import { PromotionError } from "@/lib/domain/promotions-service";
import { ReviewError } from "@/lib/domain/reviews-service";
import type { Permission } from "@/lib/domain/rbac";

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
  return assertPermission(user, permission);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "127.0.0.1";
  return request.headers.get("x-real-ip") || "127.0.0.1";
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
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function setGuestCartCookie(response: NextResponse, guestToken: string): void {
  response.cookies.set(GUEST_CART_COOKIE_NAME, guestToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function handleApiError(err: unknown): NextResponse {
  if (
    err instanceof AuthError ||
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
  const message = err instanceof Error ? err.message : "Unexpected server error.";
  return NextResponse.json({ error: message }, { status: 400 });
}
