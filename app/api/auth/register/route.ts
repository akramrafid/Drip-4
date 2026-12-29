import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkRateLimit,
  createSession,
  registerUser,
} from "@/lib/domain/auth";
import { mergeGuestCartIntoUserCart } from "@/lib/domain/cart-service";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";
import {
  assertSameOrigin,
  getClientIp,
  getGuestCartToken,
  handleApiError,
  setSessionCookie,
} from "@/lib/http/request";

const registerSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  fullName: z.string().min(2, "Enter your full name.").max(120),
  phone: z.string().max(30).optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    ensureSeededOnce();
    const ip = getClientIp(request);
    const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const body = registerSchema.parse(await request.json());
    let normalizedPhone: string | undefined;
    if (body.phone?.trim()) {
      const p = normalizeBangladeshPhone(body.phone);
      if (!p) {
        return NextResponse.json(
          { error: "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)." },
          { status: 400 },
        );
      }
      normalizedPhone = p;
    }
    const user = registerUser({
      email: body.email,
      password: body.password,
      fullName: body.fullName,
      phone: normalizedPhone,
      role: "customer",
    });

    const guestToken = await getGuestCartToken();
    mergeGuestCartIntoUserCart(guestToken, user.id);

    const { rawToken, expiresAt } = createSession(user.id, {
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    const res = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
