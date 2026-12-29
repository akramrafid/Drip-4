/**
 * Monetary utilities using integer minor units (paisa = BDT * 100).
 * Never uses binary floating point for currency arithmetic.
 */

export const MINOR_PER_MAJOR = 100;

export function majorToMinor(majorAmount: number): number {
  if (!Number.isFinite(majorAmount)) {
    throw new Error("Invalid monetary amount");
  }
  return Math.round(majorAmount * MINOR_PER_MAJOR);
}

export function minorToMajor(minorAmount: number): number {
  return minorAmount / MINOR_PER_MAJOR;
}

export function formatMoneyMinor(minorAmount: number, symbol = "৳"): string {
  const isNegative = minorAmount < 0;
  const absMinor = Math.abs(Math.round(minorAmount));
  const whole = Math.floor(absMinor / MINOR_PER_MAJOR);
  const frac = absMinor % MINOR_PER_MAJOR;
  const wholeStr = whole.toLocaleString("en-US");
  const formatted =
    frac === 0 ? `${symbol}${wholeStr}` : `${symbol}${wholeStr}.${String(frac).padStart(2, "0")}`;
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * GSM-7 safe Taka formatting for SMS messages ("Tk 1,850" instead of Unicode "৳1,850").
 */
export function formatTkMinor(minorAmount: number): string {
  return formatMoneyMinor(minorAmount, "Tk ");
}

/**
 * Integer-safe basis-point calculation using half-up rounding.
 * Example: rateBps = 750 means 7.50%.
 */
export function calcPercentBps(amountMinor: number, rateBps: number): number {
  if (amountMinor <= 0 || rateBps <= 0) return 0;
  return Math.round((amountMinor * rateBps) / 10000);
}

/**
 * Extracts tax component from a tax-inclusive gross amount.
 * tax = round(gross * rateBps / (10000 + rateBps))
 */
export function extractInclusiveTaxMinor(grossMinor: number, rateBps: number): number {
  if (grossMinor <= 0 || rateBps <= 0) return 0;
  return Math.round((grossMinor * rateBps) / (10000 + rateBps));
}
