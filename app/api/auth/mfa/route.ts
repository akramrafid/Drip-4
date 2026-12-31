import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import {
  beginUserTotpSetup,
  confirmUserTotpSetup,
  disableUserTotp,
} from "@/lib/domain/totp";
import { takeLimit } from "@/lib/http/rate-limit";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requireAuth,
} from "@/lib/http/request";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("begin") }),
  z.object({ action: z.literal("confirm"), code: z.string().min(6).max(12) }),
]);

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    return NextResponse.json({ totpEnabled: Boolean(user.totpEnabled) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    await takeLimit(request, "signIn", "mfa");
    const body = actionSchema.parse(await request.json());

    if (body.action === "begin") {
      const setup = beginUserTotpSetup(user.id);
      return NextResponse.json({
        secret: setup.secret,
        otpAuthUri: setup.otpAuthUri,
      });
    }

    const verified = confirmUserTotpSetup(user.id, body.code);
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid 6-digit code. Check your authenticator app clock and try again." },
        { status: 400 },
      );
    }

    recordAuditLog({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: "mfa.enabled",
      entityType: "user",
      entityId: user.id,
      summary: `Enabled TOTP MFA for ${user.email}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, totpEnabled: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    disableUserTotp(user.id);
    recordAuditLog({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: "mfa.disabled",
      entityType: "user",
      entityId: user.id,
      summary: `Disabled TOTP MFA for ${user.email}`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ ok: true, totpEnabled: false });
  } catch (err) {
    return handleApiError(err);
  }
}
