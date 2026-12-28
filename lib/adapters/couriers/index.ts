import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orderEvents, orders, shipments } from "@/db/schema";
import { sendNotificationEvent } from "@/lib/adapters/notifications";
import { recordAuditLog } from "@/lib/domain/audit";
import { isFeatureEnabled } from "@/lib/domain/feature-flags";
import { dispatchOutboundWebhook } from "@/lib/domain/integrations-service";
import { OrderError } from "@/lib/domain/orders-service";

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
}) {
  if (!isFeatureEnabled("courier_dispatch_enabled", true) && params.provider !== "manual") {
    throw new OrderError("Courier adapter dispatch is currently disabled.", 403);
  }

  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!order) throw new OrderError("Order not found.", 404);

  const readiness = getCourierProviderReadiness();
  const providerInfo = readiness[params.provider];
  const requestedMode = params.mode ?? "auto";

  if (requestedMode === "live" && !providerInfo.liveConfigured) {
    throw new OrderError(
      `${providerInfo.name} live credentials are not configured (${providerInfo.requiredEnv.join(", ")}). Switch to Sandbox mode or configure environment variables.`,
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

  let trackingNumber = params.manualTrackingNumber?.trim() || "";
  let trackingUrl: string | null = null;
  let dispatchMode: "live" | "sandbox" | "manual" = "manual";
  let courierDisplayName = providerInfo.name;

  if (params.provider === "manual") {
    courierDisplayName = params.customCourierName?.trim() || "Local Courier";
    if (!trackingNumber) {
      trackingNumber = `MAN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    }
    dispatchMode = "manual";
  } else if (providerInfo.liveConfigured && requestedMode !== "sandbox") {
    // Live provider adapter calls when real credentials are supplied
    if (params.provider === "steadfast") {
      const codAmount =
        order.paymentMethodCode === "cod" && order.paymentStatus !== "paid"
          ? Math.round(order.totalMinor / 100)
          : 0;
      const res = await fetch("https://portal.packzy.com/api/v1/create_order", {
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
      trackingNumber =
        data.consignment?.tracking_code ||
        `SF-${data.consignment?.consignment_id ?? crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      trackingUrl = `https://steadfast.com.bd/t/${encodeURIComponent(trackingNumber)}`;
      dispatchMode = "live";
    } else if (params.provider === "redx") {
      const codAmount =
        order.paymentMethodCode === "cod" && order.paymentStatus !== "paid"
          ? Math.round(order.totalMinor / 100)
          : 0;
      const res = await fetch("https://openapi.redx.com.bd/v1.0.0-beta/parcel", {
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
      trackingNumber =
        data.tracking_id || `RDX-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      trackingUrl = `https://redx.com.bd/track-global-parcel/?trackingId=${encodeURIComponent(trackingNumber)}`;
      dispatchMode = "live";
    } else {
      // Pathao requires OAuth token exchange + store_id; keep explicit if unconfigured
      throw new OrderError(
        "Pathao live dispatch requires PATHAO_STORE_ID & OAuth token exchange; use Sandbox mode until onboarding completes.",
        503,
      );
    }
  } else {
    // Honest Sandbox Simulation mode (clearly labeled in shipment note & response)
    const prefix =
      params.provider === "steadfast" ? "SF-SBX" : params.provider === "pathao" ? "PTH-SBX" : "RDX-SBX";
    trackingNumber = `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    trackingUrl = null;
    dispatchMode = "sandbox";
    courierDisplayName = `${providerInfo.name} (Sandbox)`;
  }

  const now = new Date().toISOString();
  const shipmentId = crypto.randomUUID();
  const noteText = [
    dispatchMode === "sandbox" ? "[SANDBOX SIMULATION — No live courier API called]" : null,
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
      status: "dispatched",
      dispatchedAt: now,
      deliveredAt: null,
      note: noteText || null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.update(orders)
    .set({ fulfillmentStatus: "shipped", updatedAt: now })
    .where(eq(orders.id, order.id))
    .run();

  db.insert(orderEvents)
    .values({
      id: crypto.randomUUID(),
      orderId: order.id,
      type: "shipment",
      message: `Dispatched via ${courierDisplayName} (Tracking: ${trackingNumber}).`,
      visibleToCustomer: true,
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
    metadata: { provider: params.provider, dispatchMode, trackingNumber },
  });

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

  void dispatchOutboundWebhook("order.updated", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    fulfillmentStatus: "shipped",
    courierName: courierDisplayName,
    trackingNumber,
    dispatchMode,
  });

  const shipment = db.select().from(shipments).where(eq(shipments.id, shipmentId)).get()!;
  return { shipment, dispatchMode };
}
