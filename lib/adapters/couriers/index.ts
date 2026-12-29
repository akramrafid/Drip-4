import crypto from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { orderEvents, orders, shipments } from "@/db/schema";
import { sendOrderLifecycleNotification } from "@/lib/adapters/notifications";
import { recordAuditLog } from "@/lib/domain/audit";
import { isFeatureEnabled } from "@/lib/domain/feature-flags";
import { dispatchOutboundWebhook } from "@/lib/domain/integrations-service";
import { formatTkMinor } from "@/lib/domain/money";
import { maybeAwardOrderLoyaltyPointsWithinTx } from "@/lib/domain/order-benefits";
import { OrderError } from "@/lib/domain/orders-service";
import { normalizeBangladeshPhone } from "@/lib/domain/phone";
import { isProductionRuntime } from "@/lib/env";

export const COURIER_PROVIDERS = ["steadfast", "pathao", "redx", "manual"] as const;
export type CourierProvider = (typeof COURIER_PROVIDERS)[number];

export function getCourierProviderReadiness() {
  return {
    steadfast: {
      name: "Steadfast Courier",
      liveConfigured: Boolean(
        process.env.STEADFAST_API_KEY?.trim() && process.env.STEADFAST_SECRET_KEY?.trim(),
      ),
      requiredEnv: ["STEADFAST_API_KEY", "STEADFAST_SECRET_KEY"],
    },
    pathao: {
      name: "Pathao Courier",
      liveConfigured: Boolean(
        process.env.PATHAO_CLIENT_ID?.trim() && process.env.PATHAO_CLIENT_SECRET?.trim(),
      ),
      requiredEnv: ["PATHAO_CLIENT_ID", "PATHAO_CLIENT_SECRET"],
    },
    redx: {
      name: "RedX Delivery",
      liveConfigured: Boolean(process.env.REDX_API_TOKEN?.trim()),
      requiredEnv: ["REDX_API_TOKEN"],
    },
    manual: {
      name: "Manual / Custom Courier",
      liveConfigured: true,
      requiredEnv: [],
    },
  };
}

export async function dispatchCourierShipment(params: {
  orderId: string;
  provider: CourierProvider;
  customCourierName?: string;
  manualTrackingNumber?: string;
  mode?: "auto" | "sandbox" | "live";
  note?: string;
  actor: { id: string; email: string; role: string };
  fetchImpl?: typeof fetch;
}) {
  if (!isFeatureEnabled("courier_dispatch_enabled", true) && params.provider !== "manual") {
    throw new OrderError("Courier adapter dispatch is currently disabled.", 403);
  }

  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new OrderError("Order not found.", 404);

  // Task 2.8 Rule 1 & Task 3.7: Block shipping cancelled, failed, refunded, or unconfirmed orders
  if (order.status === "cancelled" || order.status === "failed" || order.status === "refunded") {
    throw new OrderError(
      `Cannot book a courier parcel for a ${order.status} order.`,
      400,
    );
  }
  if (order.status === "on_hold" && order.paymentMethodCode === "cod") {
    throw new OrderError(
      "Confirm this Cash on Delivery order before booking a courier parcel.",
      400,
    );
  }

  // Task 2.8 Rule 2: Block shipping prepaid orders whose payment is not verified paid
  if (
    order.paymentMethodCode !== "cod" &&
    order.paymentMethodCode !== "exchange" &&
    order.paymentStatus !== "paid"
  ) {
    throw new OrderError(
      "Cannot ship a prepaid order before payment is verified as paid.",
      400,
    );
  }

  // Task 2.8 Rule 3: Allow only one active parcel per order
  const activeShipment = db
    .select({ id: shipments.id, trackingNumber: shipments.trackingNumber })
    .from(shipments)
    .where(and(eq(shipments.orderId, order.id), ne(shipments.status, "cancelled")))
    .limit(1)
    .get();
  if (activeShipment) {
    throw new OrderError(
      `This order already has an active parcel (${activeShipment.trackingNumber}).`,
      409,
    );
  }

  const readiness = getCourierProviderReadiness();
  const providerInfo = readiness[params.provider];
  const requestedMode = params.mode ?? "auto";
  const inProd = isProductionRuntime();

  // Task 2.8 Rule 4: Sandbox mode MUST NOT exist in production
  if (inProd && requestedMode === "sandbox") {
    throw new OrderError("Sandbox courier mode is disabled in production.", 400);
  }

  if (
    params.provider !== "manual" &&
    !providerInfo.liveConfigured &&
    (inProd || requestedMode === "live")
  ) {
    throw new OrderError(
      `${providerInfo.name} live credentials are not configured (${providerInfo.requiredEnv.join(", ")}).`,
      503,
    );
  }

  let shippingAddress: {
    recipientName?: string;
    phone?: string;
    division?: string;
    district?: string;
    area?: string;
    streetAddress?: string;
  } = {};
  try {
    shippingAddress = JSON.parse(order.shippingAddressJson);
  } catch {
    shippingAddress = {};
  }

  // Task 2.8 Rule 5: Non-production sandbox preview NEVER changes order status or messages buyer
  if (
    params.provider !== "manual" &&
    (requestedMode === "sandbox" || !providerInfo.liveConfigured)
  ) {
    return {
      simulated: true,
      dispatchMode: "sandbox" as const,
      shipment: null,
      preview: {
        provider: params.provider,
        courierName: `${providerInfo.name} (Test preview only)`,
        orderNumber: order.orderNumber,
        codAmountBdt:
          order.paymentMethodCode === "cod" && order.paymentStatus !== "paid"
            ? Math.round(order.totalMinor / 100)
            : 0,
        note: "Test preview only — order status was NOT changed and buyer was NOT messaged.",
      },
    };
  }

  const doFetch = params.fetchImpl ?? fetch;
  let trackingNumber = params.manualTrackingNumber?.trim() || "";
  let trackingUrl: string | null = null;
  let needsChecking = false;
  let dispatchMode: "live" | "manual" = "manual";
  let courierDisplayName = providerInfo.name;

  if (params.provider === "manual") {
    courierDisplayName = params.customCourierName?.trim() || "Local Courier";
    if (!trackingNumber) {
      throw new OrderError("Enter a real tracking number for manual courier dispatch.", 400);
    }
    dispatchMode = "manual";
  } else if (params.provider === "steadfast") {
    const codAmount =
      order.paymentMethodCode === "cod" && order.paymentStatus !== "paid"
        ? Math.round(order.totalMinor / 100)
        : 0;
    const recipientPhone =
      normalizeBangladeshPhone(shippingAddress.phone) ??
      normalizeBangladeshPhone(order.customerPhone) ??
      order.customerPhone;
    const res = await doFetch("https://portal.packzy.com/api/v1/create_order", {
      method: "POST",
      headers: {
        "Api-Key": process.env.STEADFAST_API_KEY!.trim(),
        "Secret-Key": process.env.STEADFAST_SECRET_KEY!.trim(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        invoice: order.orderNumber,
        recipient_name: shippingAddress.recipientName || order.customerName,
        recipient_phone: recipientPhone,
        recipient_address: `${shippingAddress.streetAddress ?? ""}, ${shippingAddress.area ?? ""}, ${shippingAddress.district ?? ""}`,
        cod_amount: codAmount,
        note: params.note || order.customerNote || "",
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new OrderError(`Steadfast API rejected consignment (HTTP ${res.status}).`, 502);
    }
    const data = (await res.json()) as {
      consignment?: { tracking_code?: string; consignment_id?: string | number };
    };
    const realCode = data.consignment?.tracking_code?.trim();
    if (realCode) {
      trackingNumber = realCode;
      trackingUrl = `https://steadfast.com.bd/t/${encodeURIComponent(trackingNumber)}`;
    } else {
      // Never invent a tracking number — flag clearly for staff review
      trackingNumber = "Needs checking";
      trackingUrl = null;
      needsChecking = true;
    }
    dispatchMode = "live";
  } else if (params.provider === "redx") {
    const codAmount =
      order.paymentMethodCode === "cod" && order.paymentStatus !== "paid"
        ? Math.round(order.totalMinor / 100)
        : 0;
    const recipientPhone =
      normalizeBangladeshPhone(shippingAddress.phone) ??
      normalizeBangladeshPhone(order.customerPhone) ??
      order.customerPhone;
    const res = await doFetch("https://openapi.redx.com.bd/v1.0.0-beta/parcel", {
      method: "POST",
      headers: {
        "API-ACCESS-TOKEN": `Bearer ${process.env.REDX_API_TOKEN!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customer_name: shippingAddress.recipientName || order.customerName,
        customer_phone: recipientPhone,
        delivery_area: shippingAddress.area || "Dhaka",
        customer_address: shippingAddress.streetAddress || "Dhaka",
        merchant_invoice_id: order.orderNumber,
        cash_collection_amount: codAmount,
        parcel_weight: 500,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new OrderError(`RedX API rejected parcel (HTTP ${res.status}).`, 502);
    }
    const data = (await res.json()) as { tracking_id?: string };
    const realId = data.tracking_id?.trim();
    if (realId) {
      trackingNumber = realId;
      trackingUrl = `https://redx.com.bd/track-global-parcel/?trackingId=${encodeURIComponent(trackingNumber)}`;
    } else {
      trackingNumber = "Needs checking";
      trackingUrl = null;
      needsChecking = true;
    }
    dispatchMode = "live";
  } else {
    throw new OrderError(
      "Pathao live booking is not configured yet (requires merchant token & store ID).",
      503,
    );
  }

  const now = new Date().toISOString();
  const shipmentId = crypto.randomUUID();
  const noteText = [
    needsChecking ? "[Needs checking: courier returned no tracking number]" : null,
    params.note?.trim() || null,
  ]
    .filter(Boolean)
    .join(" ");

  db.insert(shipments)
    .values({
      id: shipmentId,
      orderId: order.id,
      courierName: courierDisplayName,
      trackingNumber,
      trackingUrl,
      status: needsChecking ? "needs_checking" : "dispatched",
      needsChecking,
      dispatchedAt: now,
      deliveredAt: null,
      note: noteText || null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.update(orders)
    .set({
      fulfillmentStatus: "shipped",
      status: order.status === "pending_payment" || order.status === "on_hold" ? "processing" : order.status,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id))
    .run();

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "shipment",
      message: needsChecking
        ? `Parcel submitted to ${courierDisplayName} — tracking number needs checking by staff.`
        : `Dispatched via ${courierDisplayName} (Tracking: ${trackingNumber}).`,
      visibleToCustomer: !needsChecking,
      actorUserId: params.actor.id,
      createdAt: now,
    })
    .run();

  recordAuditLog({
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    action: "shipment.dispatched",
    entityType: "order",
    entityId: order.id,
    summary: `Dispatched ${order.orderNumber} via ${courierDisplayName} (${trackingNumber})`,
    metadata: { provider: params.provider, dispatchMode, trackingNumber, needsChecking },
  });

  if (!needsChecking) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
    const codDue =
      order.paymentMethodCode === "cod" &&
      order.paymentStatus !== "paid" &&
      order.totalMinor > 0;
    void sendOrderLifecycleNotification({
      eventKey: "order_shipped",
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      orderId: order.id,
      variables: {
        customerName: order.customerName,
        orderNumber: order.orderNumber,
        courierName: courierDisplayName,
        trackingNumber,
        codInstruction: codDue ? ` Please keep ${formatTkMinor(order.totalMinor)} ready.` : "",
        trackUrl: `${siteUrl}/orders/track?order=${encodeURIComponent(order.orderNumber)}`,
      },
    });
  }

  void dispatchOutboundWebhook("order.updated", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    fulfillmentStatus: "shipped",
    courierName: courierDisplayName,
    trackingNumber,
    needsChecking,
    dispatchMode,
  });

  const shipment = db.select().from(shipments).where(eq(shipments.id, shipmentId)).get()!;
  return { simulated: false, shipment, dispatchMode, needsChecking };
}

function mapSteadfastDeliveryStatus(rawStatus: string): {
  shipmentStatus: string;
  fulfillmentStatus: "shipped" | "delivered" | "returned" | null;
} {
  const s = rawStatus.trim().toLowerCase();
  if (s === "delivered" || s === "partial_delivered") {
    return { shipmentStatus: "delivered", fulfillmentStatus: "delivered" };
  }
  if (s === "cancelled" || s === "cancelled_approval_pending" || s === "returned") {
    return { shipmentStatus: "returned", fulfillmentStatus: "returned" };
  }
  if (s === "in_review" || s === "pending" || s === "hold") {
    return { shipmentStatus: "in_transit", fulfillmentStatus: null };
  }
  return { shipmentStatus: s || "dispatched", fulfillmentStatus: null };
}

function applyCourierDeliveryUpdate(params: {
  orderId: string;
  courierStatus: string;
  courierName: string;
  note?: string;
}) {
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new OrderError("Order not found.", 404);

  const mapped = mapSteadfastDeliveryStatus(params.courierStatus);
  const now = new Date().toISOString();

  const latestShipment = db
    .select()
    .from(shipments)
    .where(and(eq(shipments.orderId, order.id), ne(shipments.status, "cancelled")))
    .get();

  if (latestShipment) {
    db.update(shipments)
      .set({
        status: mapped.shipmentStatus,
        deliveredAt: mapped.shipmentStatus === "delivered" ? (latestShipment.deliveredAt ?? now) : latestShipment.deliveredAt,
        updatedAt: now,
      })
      .where(eq(shipments.id, latestShipment.id))
      .run();
  }

  let becameDelivered = false;
  if (mapped.fulfillmentStatus === "delivered" && order.fulfillmentStatus !== "delivered") {
    // Task 3.8: Set deliveredAt & fulfillmentStatus="delivered", NEVER mark COD as paid automatically
    db.update(orders)
      .set({
        fulfillmentStatus: "delivered",
        deliveredAt: order.deliveredAt ?? now,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();
    maybeAwardOrderLoyaltyPointsWithinTx(db, order.id);
    becameDelivered = true;
  } else if (mapped.fulfillmentStatus === "returned" && order.fulfillmentStatus !== "returned") {
    db.update(orders)
      .set({
        fulfillmentStatus: "returned",
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .run();
  }

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "courier_status",
      message: `${params.courierName} update: ${params.courierStatus}${params.note ? ` (${params.note})` : ""}.`,
      visibleToCustomer: mapped.fulfillmentStatus === "delivered",
      actorUserId: null,
      createdAt: now,
    })
    .run();

  if (becameDelivered) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
    void sendOrderLifecycleNotification({
      eventKey: "order_delivered",
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      orderId: order.id,
      variables: {
        customerName: order.customerName,
        orderNumber: order.orderNumber,
        trackUrl: `${siteUrl}/orders/track?order=${encodeURIComponent(order.orderNumber)}`,
      },
    });
  }

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    courierStatus: params.courierStatus,
    mappedFulfillmentStatus: mapped.fulfillmentStatus,
    paymentStatus: order.paymentStatus,
    deliveredAt: becameDelivered ? now : order.deliveredAt,
  };
}

/**
 * Task 3.8: Queries Steadfast `/status_by_invoice/{invoice}` and syncs delivery status safely.
 */
export async function checkSteadfastStatus(params: {
  orderId: string;
  fetchImpl?: typeof fetch;
}) {
  const apiKey = process.env.STEADFAST_API_KEY?.trim();
  const secretKey = process.env.STEADFAST_SECRET_KEY?.trim();
  if (!apiKey || !secretKey) {
    throw new OrderError("Steadfast API credentials are not configured.", 503);
  }
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new OrderError("Order not found.", 404);

  const doFetch = params.fetchImpl ?? fetch;
  const res = await doFetch(
    `https://portal.packzy.com/api/v1/status_by_invoice/${encodeURIComponent(order.orderNumber)}`,
    {
      method: "GET",
      headers: {
        "Api-Key": apiKey,
        "Secret-Key": secretKey,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!res.ok) {
    throw new OrderError(`Steadfast status check failed (HTTP ${res.status}).`, 502);
  }
  const data = (await res.json()) as { delivery_status?: string };
  if (!data.delivery_status) {
    throw new OrderError("Steadfast returned no delivery_status.", 502);
  }

  return applyCourierDeliveryUpdate({
    orderId: order.id,
    courierStatus: data.delivery_status,
    courierName: "Steadfast Courier",
  });
}

/**
 * Task 3.8: Processes Steadfast webhook delivery notifications using Bearer token verification.
 */
export function processSteadfastWebhook(params: {
  payload: {
    invoice?: string;
    status?: string;
    delivery_status?: string;
    tracking_message?: string;
  };
  bearerToken: string | null | undefined;
  expectedTokenOverride?: string;
}) {
  const expected = (
    params.expectedTokenOverride ?? process.env.STEADFAST_WEBHOOK_TOKEN
  )?.trim();
  if (!expected) {
    throw new OrderError("Steadfast webhook token is not configured.", 503);
  }
  const provided = (params.bearerToken ?? "").replace(/^Bearer\s+/i, "").trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length === 0 || !crypto.timingSafeEqual(a, b)) {
    throw new OrderError("Unauthorized Steadfast webhook token.", 401);
  }

  const invoice = params.payload.invoice?.trim().toUpperCase();
  const status = (params.payload.status ?? params.payload.delivery_status ?? "").trim();
  if (!invoice || !status) {
    throw new OrderError("Missing invoice or status in Steadfast webhook.", 400);
  }

  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.orderNumber, invoice)).get();
  if (!order) {
    throw new OrderError(`Order ${invoice} not found.`, 404);
  }

  return applyCourierDeliveryUpdate({
    orderId: order.id,
    courierStatus: status,
    courierName: "Steadfast Courier",
    note: params.payload.tracking_message,
  });
}
