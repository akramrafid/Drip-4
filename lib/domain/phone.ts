const BANGLA_DIGITS: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;

export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch);
}

/**
 * Normalizes a Bangladesh mobile number to canonical 11-digit `01XXXXXXXXX` form.
 * Accepts `01XXXXXXXXX`, `+8801XXXXXXXXX`, `8801XXXXXXXXX`, spaces, dashes, and Bangla digits.
 * Returns `null` if the input is not a valid Bangladesh mobile number.
 */
export function normalizeBangladeshPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const ascii = toAsciiDigits(input).trim();
  const cleaned = ascii.replace(/[\s\-().]/g, "");
  if (!cleaned) return null;

  let digits = cleaned;
  if (digits.startsWith("+880")) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith("880") && digits.length === 13) {
    digits = `0${digits.slice(3)}`;
  } else if (digits.startsWith("+")) {
    return null;
  }

  if (!BD_MOBILE_REGEX.test(digits)) {
    return null;
  }
  return digits;
}

export function isValidBangladeshPhone(input: string | null | undefined): boolean {
  return normalizeBangladeshPhone(input) !== null;
}

export function maskPhone(phone: string | null | undefined): string {
  const normalized = normalizeBangladeshPhone(phone);
  if (normalized) {
    return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
  }
  const digits = toAsciiDigits(phone ?? "").replace(/\D/g, "");
  if (digits.length >= 6) {
    return `${digits.slice(0, 2)}****${digits.slice(-2)}`;
  }
  return "***";
}

export function maskName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Customer";
  return parts
    .map((p) => (p.length <= 1 ? p : `${p[0]}${"*".repeat(Math.min(3, p.length - 1))}`))
    .join(" ");
}
