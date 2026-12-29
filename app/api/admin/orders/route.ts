import { desc, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { recordAuditLog } from "@/lib/domain/audit";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { placeOrder } from "@/lib/domain/orders-service";
import {
  assertSameOrigin,
  getClientIp,
  handleApiError,
  requirePermission,
} from "@/lib/http/request";

const manualOrderSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1, "Add at least one item."),
  customerName: z.string().min(2).max(120),
  customerEmail: z
    .string()
    .trim()
    .max(180)
    .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Invalid email.")
    .optional()
    .default(""),
  customerPhone: z.string().min(7).max(30),
  shippingZoneId: z.string().optional().nullable(),
  deliveryMode: z.enum(["delivery", "pickup"]).optional(),
  paymentMethodCode: z.string().min(1),
  paymentReference: z.string().max(120).optional().nullable(),
  paymentSenderLast4: z.string().max(10).optional().nullable(),
  customerNote: z.string().max(500).optional().nullable(),
  shippingAddress: z.object({
    recipientName: z.string().min(2).max(120),
    phone: z.string().min(7).max(30),
    division: z.string().min(2).max(60),
    district: z.string().min(2).max(60),
    area: z.string().min(2).max(80),
    streetAddress: z.string().min(4).max(250),
    postalCode: z.string().max(20).optional(),
  }),
});

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("orders:read");
    ensureSeededOnce();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim() || "all";
    const queue = searchParams.get("queue")?.trim() || "all";
    const q = searchParams.get("q")?.trim().toLowerCase() || "";

    const db = getDb();
    let rows = db.select().from(orders).orderBy(desc(orders.createdAt)).all();
    if (status !== "all") {
      rows = rows.filter((o) => o.status === status);
    }
    if (queue === "payments_to_check") {
      rows = rows.filter(
        (o) =>
          o.paymentStatus === "pending_verification" &&
          o.status !== "cancelled" &&
          o.status !== "refunded",
      );
    } else if (queue === "cod_waiting") {
      rows = rows.filter((o) => o.paymentMethodCode === "cod" && o.status === "on_hold");
    } else if (queue === "refund_needed") {
      rows = rows.filter((o) => Boolean(o.needsRefundReview));
    }
    if (q) {
      rows = rows.filter((o) =>
        `${o.orderNumber} ${o.customerName} ${o.customerEmail} ${o.customerPhone} ${o.paymentReference ?? ""}`
          .toLowerCase()
          .includes(q),
      );
    }

    const enriched = rows.map((o) => {
      const items = db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).all();
      return { ...o, itemCount: items.reduce((s, i) => s + i.quantity, 0), items };
    });

    return NextResponse.json({ orders: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requirePermission("orders:write");
    const body = manualOrderSchema.parse(await request.json());

    const result = placeOrder({
      ...body,
      actorUserId: actor.id,
    });

    recordAuditLog({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "order.created_manual",
      entityType: "order",
      entityId: result.order.id,
      summary: `Created manual order ${result.order.orderNumber} for ${body.customerName}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ order: result.order }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
