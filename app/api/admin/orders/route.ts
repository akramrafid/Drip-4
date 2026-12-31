import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { orderItems, orders, type OrderStatus } from "@/db/schema";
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

/** Orders in one answer. `?before=<id of the last one>` gives the next, older ones. */
const PAGE_SIZE = 50;

const WORK_LISTS = new Map([
  [
    "payments_to_check",
    and(
      eq(orders.paymentStatus, "pending_verification"),
      notInArray(orders.status, ["cancelled", "refunded"]),
    ),
  ],
  ["cod_waiting", and(eq(orders.paymentMethodCode, "cod"), eq(orders.status, "on_hold"))],
  ["refund_needed", eq(orders.needsRefundReview, true)],
]);

export async function GET(request: Request) {
  await connection();
  try {
    await requirePermission("orders:read");
    ensureSeededOnce();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim() || "all";
    const queue = searchParams.get("queue")?.trim() || "all";
    const q = searchParams.get("q")?.trim() || "";
    const before = searchParams.get("before") || "";

    const db = getDb();
    const rows = db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        paymentMethodName: orders.paymentMethodName,
        paymentReference: orders.paymentReference,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(
        and(
          status === "all" ? undefined : eq(orders.status, status as OrderStatus),
          WORK_LISTS.get(queue),
          // shortcut: the search reads every order (35 ms with 45,000), a text index comes with Postgres (W1.2)
          q
            ? sql`instr(lower(${orders.orderNumber} || ' ' || ${orders.customerName} || ' ' || ${orders.customerEmail} || ' ' || ${orders.customerPhone} || ' ' || coalesce(${orders.paymentReference}, '')), lower(${q})) > 0`
            : undefined,
          before
            ? sql`(${orders.createdAt}, ${orders.id}) < (select created_at, id from orders where id = ${before})`
            : undefined,
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(PAGE_SIZE + 1) // One more tells whether there is a next page.
      .all();

    const page = rows.slice(0, PAGE_SIZE);
    const pieces = new Map(
      db
        .select({ orderId: orderItems.orderId, count: sql<number>`sum(${orderItems.quantity})` })
        .from(orderItems)
        .where(
          inArray(
            orderItems.orderId,
            page.map((o) => o.id),
          ),
        )
        .groupBy(orderItems.orderId)
        .all()
        .map((row) => [row.orderId, row.count]),
    );

    return NextResponse.json({
      orders: page.map((o) => ({ ...o, itemCount: pieces.get(o.id) ?? 0 })),
      hasMore: rows.length > PAGE_SIZE,
    });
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
