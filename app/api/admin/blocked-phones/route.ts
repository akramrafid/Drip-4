import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  blockPhoneNumber,
  listBlockedPhones,
  unblockPhoneNumber,
} from "@/lib/domain/cod-service";
import { assertSameOrigin, handleApiError, requirePermission } from "@/lib/http/request";

const blockSchema = z.object({
  phone: z.string().min(7).max(30),
  reason: z.string().min(3, "Enter a reason for blocking.").max(240),
});

const unblockSchema = z.object({
  phone: z.string().min(7).max(30),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("orders:read");
    return NextResponse.json({ blockedPhones: listBlockedPhones() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const body = blockSchema.parse(await request.json());
    const entry = blockPhoneNumber({
      phone: body.phone,
      reason: body.reason,
      actor: { id: actor.id, email: actor.email, role: actor.role },
    });
    return NextResponse.json({ blockedPhone: entry }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const body = unblockSchema.parse(await request.json());
    const result = unblockPhoneNumber(body.phone, {
      id: actor.id,
      email: actor.email,
      role: actor.role,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
