import { NextResponse } from "next/server";
import { processSignedPaymentWebhook } from "@/lib/adapters/payments";
import { handleApiError } from "@/lib/http/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    const rawBody = await request.text();
    const signature =
      request.headers.get("x-drip4-signature") ||
      request.headers.get("x-webhook-signature");

    const result = processSignedPaymentWebhook({
      provider,
      rawBody,
      signatureHeader: signature,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
