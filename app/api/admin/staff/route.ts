import { desc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { USER_ROLES, users } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { registerUser } from "@/lib/domain/auth";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const createStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters."),
  fullName: z.string().min(2).max(120),
  phone: z.string().max(30).optional(),
  role: z.enum(["admin", "store_manager", "order_manager", "inventory_staff"]),
});

const patchStaffSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    await requirePermission("staff:manage");
    const db = getDb();
    const rows = db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .all();

    return NextResponse.json({
      staff: rows.filter((u) => u.role !== "customer"),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("staff:manage");
    const body = createStaffSchema.parse(await request.json());
    const created = registerUser(body);

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "staff.created",
      entityType: "user",
      entityId: created.id,
      summary: `Created staff account ${created.email} (${created.role})`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ staff: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("staff:manage");
    const body = patchStaffSchema.parse(await request.json());

    if (body.userId === actor.id && body.isActive === false) {
      return NextResponse.json(
        { error: "You cannot deactivate your own active account." },
        { status: 400 },
      );
    }

    const db = getDb();
    const target = db.select().from(users).where(eq(users.id, body.userId)).get();
    if (!target) {
      return NextResponse.json({ error: "Staff user not found." }, { status: 404 });
    }
    if (target.role === "owner" && actor.role !== "owner") {
      return NextResponse.json(
        { error: "Only a store owner can modify an owner account." },
        { status: 403 },
      );
    }

    db.update(users)
      .set({
        role: body.role ?? target.role,
        isActive: body.isActive ?? target.isActive,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, target.id))
      .run();

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "staff.updated",
      entityType: "user",
      entityId: target.id,
      summary: `Updated staff ${target.email} -> role=${body.role ?? target.role}, active=${body.isActive ?? target.isActive}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
