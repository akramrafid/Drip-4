import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, consumePasswordResetToken } from "@/lib/domain/auth";
import { assertSameOrigin, getClientIp, handleApiError } from "@/lib/http/request";

const schema = z.object({
  token: z.string().min(10, "Reset token is required."),
  newPassword: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`reset:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many attempts. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }
    const { token, newPassword } = schema.parse(await request.json());
    consumePasswordResetToken(token, newPassword);
    return NextResponse.json({
      ok: true,
      message: "Password updated. You can now sign in with your new password.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
