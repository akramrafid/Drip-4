import type { FulfillmentStatus, OrderStatus, PaymentStatus } from "@/db/schema";

export type OrderWorkflowStep =
  | "waiting"
  | "confirmed"
  | "packed"
  | "shipped"
  | "delivered"
  | "completed"
  | "returned"
  | "cancelled_or_failed"
  | "refunded";

export function deriveOrderWorkflowStep(state: {
  status: OrderStatus;
  fulfillmentStatus: FulfillmentStatus;
}): OrderWorkflowStep {
  if (state.status === "refunded") return "refunded";
  if (state.status === "cancelled" || state.status === "failed") return "cancelled_or_failed";
  if (state.fulfillmentStatus === "returned") return "returned";
  if (state.status === "completed") return "completed";
  if (state.status === "pending_payment" || state.status === "on_hold") return "waiting";
  // status === "processing"
  if (state.fulfillmentStatus === "delivered") return "delivered";
  if (state.fulfillmentStatus === "shipped") return "shipped";
  if (state.fulfillmentStatus === "packing") return "packed";
  return "confirmed";
}

export function validateOrderTransition(params: {
  current: {
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    fulfillmentStatus: FulfillmentStatus;
  };
  next: {
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    fulfillmentStatus: FulfillmentStatus;
  };
  actorRole: string;
  fromReturnRequest?: boolean;
}): {
  ok: boolean;
  reason?: string;
  fromStep: OrderWorkflowStep;
  toStep: OrderWorkflowStep;
  isReopen: boolean;
} {
  const fromStep = deriveOrderWorkflowStep(params.current);
  const toStep = deriveOrderWorkflowStep(params.next);

  // Refunded is terminal — no status or fulfillment changes allowed
  if (fromStep === "refunded") {
    if (
      params.next.status !== params.current.status ||
      params.next.fulfillmentStatus !== params.current.fulfillmentStatus ||
      params.next.paymentStatus !== params.current.paymentStatus
    ) {
      return {
        ok: false,
        reason: "Refunded orders are final and cannot be changed.",
        fromStep,
        toStep,
        isReopen: false,
      };
    }
    return { ok: true, fromStep, toStep, isReopen: false };
  }

  // Waiting orders (on_hold / pending_payment) CANNOT be packed, shipped, or delivered while still waiting
  if (
    toStep === "waiting" &&
    (params.next.fulfillmentStatus === "packing" ||
      params.next.fulfillmentStatus === "shipped" ||
      params.next.fulfillmentStatus === "delivered")
  ) {
    return {
      ok: false,
      reason: "Order must be confirmed before packing, shipping, or delivering (not allowed while waiting).",
      fromStep,
      toStep,
      isReopen: false,
    };
  }

  // Same logical step (e.g., adding notes, verifying payment while staying in step)
  if (fromStep === toStep) {
    // Disallow changing between cancelled <-> failed directly
    if (
      fromStep === "cancelled_or_failed" &&
      params.next.status !== params.current.status
    ) {
      return {
        ok: false,
        reason: `Cannot move directly from ${params.current.status} to ${params.next.status}. Re-open to Confirmed first.`,
        fromStep,
        toStep,
        isReopen: false,
      };
    }
    return { ok: true, fromStep, toStep, isReopen: false };
  }

  switch (fromStep) {
    case "waiting":
      if (toStep === "confirmed" || toStep === "cancelled_or_failed") {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      break;

    case "confirmed":
      if (toStep === "packed" || (toStep === "cancelled_or_failed" && params.next.status === "cancelled")) {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      break;

    case "packed":
      if (toStep === "shipped" || (toStep === "cancelled_or_failed" && params.next.status === "cancelled")) {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      break;

    case "shipped":
      if (toStep === "delivered" || toStep === "returned") {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      break;

    case "delivered":
      if (toStep === "completed" || toStep === "returned") {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      break;

    case "completed":
      if (toStep === "returned" && params.fromReturnRequest) {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      if (toStep === "returned") {
        return {
          ok: false,
          reason: "Completed orders can only be returned through a return request.",
          fromStep,
          toStep,
          isReopen: false,
        };
      }
      break;

    case "returned":
      if (toStep === "refunded") {
        return { ok: true, fromStep, toStep, isReopen: false };
      }
      if (toStep === "cancelled_or_failed" && params.next.status === "cancelled") {
        if (params.current.paymentStatus === "unpaid") {
          return { ok: true, fromStep, toStep, isReopen: false };
        }
        return {
          ok: false,
          reason: "Returned orders that have been paid must be refunded, not cancelled.",
          fromStep,
          toStep,
          isReopen: false,
        };
      }
      break;

    case "cancelled_or_failed":
      if (toStep === "confirmed") {
        if (params.actorRole !== "owner" && params.actorRole !== "admin") {
          return {
            ok: false,
            reason: "Only a store owner or admin can re-open a cancelled or failed order.",
            fromStep,
            toStep,
            isReopen: false,
          };
        }
        return { ok: true, fromStep, toStep, isReopen: true };
      }
      break;
  }

  return {
    ok: false,
    reason: `Order move from "${fromStep}" to "${toStep}" is not allowed.`,
    fromStep,
    toStep,
    isReopen: false,
  };
}
