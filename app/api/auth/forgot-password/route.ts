import { NextResponse } from "next/server";
import { z } from "zod";
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { checkRateLimit, createPasswordResetToken } from "@/lib/domain/auth";
import { assertSameOrigin, getClientIp, handleApiError } from "@/lib/http/request";

const schema = z.object({
  email: z.string().email("Enter a valid email address."),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`forgot:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const { email } = schema.parse(await request.json());
    const created = createPasswordResetToken(email);

    if (created) {
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
      const resetUrl = `${siteUrl}/account?resetToken=${encodeURIComponent(created.rawToken)}`;
      await sendNotificationEvent({
        eventKey: "password_reset",
        recipient: created.user.email,
        variables: {
          customerName: created.user.fullName,
          resetUrl,
        },
        referenceType: "user",
        referenceId: created.user.id,
      });
    }

    // Always return generic confirmation to avoid email enumeration
    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, a password reset link has been dispatched (check Admin -> Notifications in local dev mode).",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
