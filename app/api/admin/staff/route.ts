import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { USER_ROLES } from "@/db/schema";
import {
  createStaffAccount,
  listStaffAccounts,
  updateStaffAccount,
} from "@/lib/domain/staff-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const createStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12, "Staff password must be at least 12 characters."),
  fullName: z.string().min(2).max(120),
  phone: z.string().max(30).optional(),
  role: z.enum(["owner", "admin", "store_manager", "order_manager", "inventory_staff"]),
});

const patchStaffSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(12).optional(),
});

export async function GET() {
  await connection();
  try {
    const actor = await requirePermission("staff:manage");
    const staff = listStaffAccounts(actor);
    return NextResponse.json({ staff });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("staff:manage");
    const body = createStaffSchema.parse(await request.json());
    const created = createStaffAccount(actor, body, getClientIp(request));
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
    updateStaffAccount(actor, body, getClientIp(request));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
