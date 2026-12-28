import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/domain/audit";
import { formatMoneyMinor } from "@/lib/domain/money";
import {
  issueGiftCard,
  listGiftCards,
  toggleGiftCardActive,
} from "@/lib/domain/promotions-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const issueSchema = z.object({
  code: z.string().max(40).optional(),
  initialBalanceMinor: z.number().int().min(100).max(50_000_000),
  recipientEmail: z.string().email().or(z.literal("")).nullable().optional(),
  recipientName: z.string().max(100).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

const patchSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("coupons:manage");
    return NextResponse.json({ giftCards: listGiftCards() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("coupons:manage");
    const body = issueSchema.parse(await request.json());
    const card = issueGiftCard({
      ...body,
      recipientEmail: body.recipientEmail || null,
      issuedByUserId: actor.id,
    });
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "gift_card.issued",
      entityType: "gift_card",
      entityId: card.id,
      summary: `Issued gift card ${card.code} for ${formatMoneyMinor(card.initialBalanceMinor)}`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ giftCard: card }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("coupons:manage");
    const body = patchSchema.parse(await request.json());
    const card = toggleGiftCardActive(body.id, body.isActive);
    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "gift_card.updated",
      entityType: "gift_card",
      entityId: card.id,
      summary: `Set gift card ${card.code} active=${card.isActive}`,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ giftCard: card });
  } catch (err) {
    return handleApiError(err);
  }
}
