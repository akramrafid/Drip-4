import crypto from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { orderEvents, orders, shipments } from "@/db/schema";
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { recordAuditLog } from "@/lib/domain/audit";
import { isFeatureEnabled } from "@/lib/domain/feature-flags";
import { dispatchOutboundWebhook } from "@/lib/domain/integrations-service";
import { OrderError } from "@/lib/domain/orders-service";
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

  // Task 2.8 Rule 1: Block shipping cancelled, failed, or refunded orders
  if (order.status === "cancelled" || order.status === "failed" || order.status === "refunded") {
    throw new OrderError(
      `Cannot book a courier parcel for a ${order.status} order.`,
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
        recipient_phone: shippingAddress.phone || order.customerPhone,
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
    const res = await doFetch("https://openapi.redx.com.bd/v1.0.0-beta/parcel", {
      method: "POST",
      headers: {
        "API-ACCESS-TOKEN": `Bearer ${process.env.REDX_API_TOKEN!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customer_name: shippingAddress.recipientName || order.customerName,
        customer_phone: shippingAddress.phone || order.customerPhone,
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
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    void sendNotificationEvent({
      eventKey: "order_shipped",
      recipient: order.customerEmail,
      variables: {
        customerName: order.customerName,
        orderNumber: order.orderNumber,
        courierName: courierDisplayName,
        trackingNumber,
        trackUrl: `${siteUrl}/orders/track?order=${encodeURIComponent(order.orderNumber)}`,
      },
      referenceType: "order",
      referenceId: order.id,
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
