import { NextResponse } from "next/server";
import { z } from "zod";
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { createPasswordResetToken } from "@/lib/domain/auth";
import { takeLimit } from "@/lib/http/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http/request";

const schema = z.object({
  email: z.string().email("Enter a valid email address."),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { email } = schema.parse(await request.json());
    // Counted for every address, known or not, so the answer never tells who has an account.
    await takeLimit(request, "resetLink", "reset_link", email.toLowerCase());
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
        "If we find an account for that email, we will send a link to reset the password.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
