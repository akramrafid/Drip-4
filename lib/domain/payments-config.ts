const PLACEHOLDER_PATTERNS = [
  /configure your/i,
  /admin\s*->/i,
  /placeholder/i,
  /017xx/i,
  /01xxx/i,
  /your bkash/i,
  /your nagad/i,
];

export const MANUAL_MFS_CODES = new Set(["manual_bkash", "manual_nagad"]);
export const VALID_ACCOUNT_TYPES = ["payment", "send_money", "bank"] as const;
export type PaymentAccountType = (typeof VALID_ACCOUNT_TYPES)[number];

export function containsSetupPlaceholder(text: string | null | undefined): boolean {
  const s = text?.trim() ?? "";
  if (!s) return false;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(s));
}

export function extractMerchantNumber(accountDetails: string | null | undefined): string | null {
  const raw = accountDetails?.trim() ?? "";
  if (!raw || containsSetupPlaceholder(raw)) return null;
  const match = raw.match(/(?:\+?880|0)1[3-9]\d{8}/) ?? raw.match(/\d[\d\s-]{8,14}\d/);
  return match ? match[0].replace(/\s+/g, "") : null;
}

/**
 * Task 3.4: Manual bKash and Nagad methods MUST NOT be shown or enabled until a real number
 * and account type ("payment" or "send_money") are configured without setup placeholder text.
 */
export function isManualPaymentMethodReady(pm: {
  code: string;
  accountDetails?: string | null;
  accountType?: string | null;
  instructions?: string | null;
}): boolean {
  if (!MANUAL_MFS_CODES.has(pm.code)) {
    return true;
  }
  if (containsSetupPlaceholder(pm.accountDetails) || containsSetupPlaceholder(pm.instructions)) {
    return false;
  }
  const num = extractMerchantNumber(pm.accountDetails);
  if (!num) return false;
  if (pm.accountType !== "payment" && pm.accountType !== "send_money") {
    return false;
  }
  return true;
}

export function paymentActionLabelForType(accountType: string | null | undefined): string {
  if (accountType === "send_money") return "Send Money";
  if (accountType === "payment") return "Payment";
  return "Payment";
}
