import { NextResponse, type NextRequest } from "next/server";
import { getOrderByNumberAndAccessKey } from "@/lib/domain/orders-service";

const notFoundResponse = (request: NextRequest) =>
  NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Task 3.9: Return true HTTP 404 for private order confirmation pages with missing or wrong key
  const orderMatch = pathname.match(/^\/orders\/([^/]+)$/);
  if (orderMatch) {
    let orderNumber: string;
    try {
      orderNumber = decodeURIComponent(orderMatch[1]);
    } catch {
      return notFoundResponse(request);
    }
    if (orderNumber.toLowerCase() === "track") {
      return NextResponse.next();
    }
    const key = searchParams.get("key");
    const found = getOrderByNumberAndAccessKey(orderNumber, key);
    if (!found) {
      return notFoundResponse(request);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/orders/:orderNumber"],
};
