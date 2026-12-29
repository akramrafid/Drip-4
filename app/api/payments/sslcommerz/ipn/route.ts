import { NextResponse } from "next/server";
import { processSslcommerzIpn } from "@/lib/adapters/payments/sslcommerz";
import { handleApiError } from "@/lib/http/request";

/**
 * Task 3.5: Official SSLCommerz IPN listener (receives application/x-www-form-urlencoded POST
 * and always verifies via SSLCommerz Order Validation API before mutating any order).
 */
export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    const formData: Record<string, string> = {};

    if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      for (const [k, v] of fd.entries()) {
        if (typeof v === "string") formData[k] = v;
      }
    } else {
      const raw = await request.text();
      const params = new URLSearchParams(raw);
      for (const [k, v] of params.entries()) {
        formData[k] = v;
      }
    }

    const result = await processSslcommerzIpn({ formData });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
