import { z } from "zod";
import { isLimitKey, LIMIT_KEYS, LIMIT_SETTINGS, parseLimit } from "./limit-settings";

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
  // Written by the seed. The settings screen sends every stored key back, so each one must be allowed.
  "contact_phone",
  "currency_code",
  "loyalty_point_value_minor",
  ...LIMIT_KEYS,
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
    for (const [key, value] of Object.entries(obj)) {
      if (!allowedKeySet.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Unknown store setting key "${key}".`,
        });
      }
      // Every point is worth this much at checkout, so a wrong text here would break all totals.
      if (key === "loyalty_point_value_minor" && !/^[1-9]\d{0,5}$/.test(value)) {
        ctx.addIssue({
          code: "custom",
          message: "Value of one loyalty point: enter a whole number of paisa from 1 to 999,999.",
        });
      }
      if (isLimitKey(key) && parseLimit(key, value) === null) {
        const { label, max } = LIMIT_SETTINGS[key];
        ctx.addIssue({
          code: "custom",
          message: `${label}: enter a whole number from 1 to ${max.toLocaleString("en")}.`,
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
