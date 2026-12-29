import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { addresses } from "@/db/schema";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";
import { assertSameOrigin, handleApiError, requireAuth } from "@/lib/http/request";

const addressSchema = z.object({
  label: z.string().min(1).max(40).default("Home"),
  recipientName: z.string().min(2).max(120),
  phone: z.string().min(7).max(30),
  division: z.string().min(2).max(60),
  district: z.string().min(2).max(60),
  area: z.string().min(2).max(80),
  streetAddress: z.string().min(4).max(250),
  postalCode: z.string().max(20).optional(),
  isDefault: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    const user = await requireAuth();
    const db = getDb();
    const rows = db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, user.id))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt))
      .all();
    return NextResponse.json({ addresses: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const body = addressSchema.parse(await request.json());
    const normalizedPhone = normalizeBangladeshPhone(body.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)." },
        { status: 400 },
      );
    }
    const db = getDb();
    const now = new Date().toISOString();

    if (body.isDefault) {
      db.update(addresses)
        .set({ isDefault: false, updatedAt: now })
        .where(eq(addresses.userId, user.id))
        .run();
    }

    const id = crypto.randomUUID();
    db.insert(addresses)
      .values({
        id,
        userId: user.id,
        label: body.label,
        recipientName: body.recipientName,
        phone: normalizedPhone,
        division: body.division,
        district: body.district,
        area: body.area,
        streetAddress: body.streetAddress,
        postalCode: body.postalCode || null,
        isDefault: Boolean(body.isDefault),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const created = db.select().from(addresses).where(eq(addresses.id, id)).get();
    return NextResponse.json({ address: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Address ID is required." }, { status: 400 });
    }
    const db = getDb();
    db.delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, user.id)))
      .run();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
