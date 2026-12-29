import { NextResponse } from "next/server";

/**
 * Task 3.5 Rule 5: Shoppers returning from SSLCommerz often arrive via cross-site POST
 * where SameSite cookies may be omitted. Answer with an HTTP 303 redirect to the private
 * order confirmation page (`/orders/[orderNumber]?key=...&payment=...`).
 * Never marks an order as paid from this redirect; only the validated IPN marks orders paid.
 */
function buildRedirect(request: Request): NextResponse {
  const url = new URL(request.url);
  const orderNumber = url.searchParams.get("order")?.trim() || "";
  const key = url.searchParams.get("key")?.trim() || "";
  const result = url.searchParams.get("result")?.trim() || "return";

  const target =
    orderNumber && key
      ? `/orders/${encodeURIComponent(orderNumber)}?key=${encodeURIComponent(key)}&payment=${encodeURIComponent(result)}`
      : orderNumber
        ? `/orders/track?order=${encodeURIComponent(orderNumber)}`
        : "/orders/track";

  return NextResponse.redirect(new URL(target, url.origin), { status: 303 });
}

export async function POST(request: Request) {
  return buildRedirect(request);
}

export async function GET(request: Request) {
  return buildRedirect(request);
}
