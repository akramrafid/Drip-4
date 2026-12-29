import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { changeUserPassword, checkRateLimit, createSession } from "@/lib/domain/auth";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requireAuth,
  setSessionCookie,
} from "@/lib/http/request";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: z.string().min(8, "Enter a new password."),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`chpwd:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many attempts. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const user = await requireAuth();
    const body = schema.parse(await request.json());
    const updated = changeUserPassword(user.id, body.currentPassword, body.newPassword);

    const { rawToken, expiresAt } = createSession(updated.id, {
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    recordAuditLog({
      actorUserId: updated.id,
      actorEmail: updated.email,
      actorRole: updated.role,
      action: "auth.password_changed",
      entityType: "user",
      entityId: updated.id,
      summary: `Password changed for ${updated.email} (previous sessions revoked)`,
      ipAddress: ip,
    });

    const res = NextResponse.json({ ok: true, user: updated });
    setSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
