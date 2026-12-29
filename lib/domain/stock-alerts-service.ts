import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { productVariants, stockAlerts } from "@/db/schema";
import { normalizeBangladeshPhone } from "./phone";

export class StockAlertError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Layout 4: Saves a back-in-stock alert request for a sold-out variant (phone or email + consent).
 */
export function registerStockAlert(params: {
  productId: string;
  variantId: string;
  contact: string;
  consent: boolean;
}) {
  if (!params.consent) {
    throw new StockAlertError("Please tick the box so we have your permission to notify you.", 400);
  }
  const raw = params.contact.trim();
  const phone = normalizeBangladeshPhone(raw);
  const isEmail = !phone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  if (!phone && !isEmail) {
    throw new StockAlertError(
      "Enter a valid 11-digit Bangladesh mobile number or email address.",
      400,
    );
  }

  const db = getDb();
  const variant = db
    .select()
    .from(productVariants)
    .where(and(eq(productVariants.id, params.variantId), eq(productVariants.productId, params.productId)))
    .get();
  if (!variant) {
    throw new StockAlertError("Selected size was not found.", 404);
  }

  const contact = phone ?? raw.toLowerCase();
  const channel: "sms" | "email" = phone ? "sms" : "email";
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.insert(stockAlerts)
    .values({
      id,
      productId: params.productId,
      variantId: params.variantId,
      contact,
      channel,
      notifiedAt: null,
      createdAt: now,
    })
    .run();

  return { id, contact, channel, size: variant.size };
}
