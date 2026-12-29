import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/domain/auth";
import { getPublishedProductBySlug } from "@/lib/domain/catalog-service";
import { registerStockAlert, StockAlertError } from "@/lib/domain/stock-alerts-service";
import { assertSameOrigin, getClientIp, handleApiError } from "@/lib/http/request";

const schema = z.object({
  variantId: z.string().min(1),
  contact: z.string().min(5).max(160),
  consent: z.boolean(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`stock_alert:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const { slug } = await context.params;
    const product = getPublishedProductBySlug(slug);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const body = schema.parse(await request.json());
    const saved = registerStockAlert({
      productId: product.id,
      variantId: body.variantId,
      contact: body.contact,
      consent: body.consent,
    });
    return NextResponse.json(
      {
        ok: true,
        alert: saved,
        message: `Got it! We will message ${saved.contact} if size ${saved.size} comes back in stock.`,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof StockAlertError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return handleApiError(err);
  }
}
