import { z } from "zod";

export const ALLOWED_STORE_SETTING_KEYS = [
  "store_name",
  "store_tagline",
  "hero_caption",
  "announcement_bar",
  "contact_email",
  "support_phone",
  "whatsapp_number",
  "support_hours",
  "business_address",
  "currency",
  "currency_symbol",
  "theme_preset",
  "return_window_days",
  "reservation_ttl_minutes",
  "loyalty_earn_bdt_per_point",
  "loyalty_point_value_bdt",
  "unpaid_order_expiry_minutes",
  "cod_confirmation_mode",
  "cod_confirmation_min_minor",
  "cod_max_open_orders",
  "cod_outside_dhaka_advance_minor",
  "social_facebook",
  "social_instagram",
  "social_tiktok",
  "social_youtube",
] as const;

export type StoreSettingKey = (typeof ALLOWED_STORE_SETTING_KEYS)[number];

export const PUBLIC_STORE_SETTING_KEYS = [
  "store_name",
  "store_tagline",
  "hero_caption",
  "announcement_bar",
  "contact_email",
  "support_phone",
  "whatsapp_number",
  "support_hours",
  "business_address",
  "currency",
  "currency_symbol",
  "theme_preset",
  "return_window_days",
  "social_facebook",
  "social_instagram",
  "social_tiktok",
  "social_youtube",
] as const;

export type PublicStoreSettingKey = (typeof PUBLIC_STORE_SETTING_KEYS)[number];

const allowedKeySet = new Set<string>(ALLOWED_STORE_SETTING_KEYS);

export const storeSettingsPatchSchema = z
  .record(z.string(), z.string().max(1000))
  .superRefine((obj, ctx) => {
    for (const key of Object.keys(obj)) {
      if (!allowedKeySet.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Unknown store setting key "${key}".`,
        });
      }
    }
  });

export function pickPublicStoreSettings(
  rawMap: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of PUBLIC_STORE_SETTING_KEYS) {
    if (rawMap[key] !== undefined) {
      result[key] = rawMap[key];
    }
  }
  return result;
}
