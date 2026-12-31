import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateUser,
  createSession,
} from "@/lib/domain/auth";
import { mergeGuestCartIntoUserCart } from "@/lib/domain/cart-service";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { isProductionRuntime } from "@/lib/env";
import { takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getClientIp,
  getGuestCartToken,
  handleApiError,
  setSessionCookie,
} from "@/lib/http/request";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  totpCode: z.string().max(12).optional().nullable(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    ensureSeededOnce();
    const ip = getClientIp(request);
    await takeLimit(request, "signIn", "login");

    const body = loginSchema.parse(await request.json());
    const user = authenticateUser(body.email, body.password, body.totpCode);

    const guestToken = await getGuestCartToken();
    mergeGuestCartIntoUserCart(guestToken, user.id);

    const { rawToken, expiresAt } = createSession(user.id, {
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    const res = NextResponse.json({
      user,
      mustChangePassword: Boolean(user.mustChangePassword),
      mfaSetupRequired:
        isProductionRuntime() &&
        (user.role === "owner" || user.role === "admin") &&
        !user.totpEnabled,
    });
    setSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    if (err instanceof Error && err.message === "MFA_REQUIRED") {
      return NextResponse.json(
        { error: "Enter your 6-digit authenticator code.", mfaRequired: true },
        { status: 401 },
      );
    }
    return handleApiError(err);
  }
}
