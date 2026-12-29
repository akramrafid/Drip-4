import { NextResponse } from "next/server";
import { processSteadfastWebhook } from "@/lib/adapters/couriers";
import { handleApiError } from "@/lib/http/request";

/**
 * Task 3.8: Steadfast delivery status webhook verified with Bearer token (`STEADFAST_WEBHOOK_TOKEN`).
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const payload = (await request.json()) as {
      invoice?: string;
      status?: string;
      delivery_status?: string;
      tracking_message?: string;
    };
    const result = processSteadfastWebhook({
      payload,
      bearerToken: authHeader,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
