export const DHAKA_TIMEZONE = "Asia/Dhaka";
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000; // Bangladesh Standard Time is fixed UTC+06:00 (no DST)

function toDate(value: Date | string = new Date()): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Returns YYYY-MM-DD in Asia/Dhaka time (UTC+06:00).
 */
export function getDhakaDayKey(value: Date | string = new Date()): string {
  const d = toDate(value);
  const shifted = new Date(d.getTime() + DHAKA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns YYYYMMDD in Asia/Dhaka time (used for order numbers).
 */
export function getDhakaDayCompact(value: Date | string = new Date()): string {
  return getDhakaDayKey(value).replace(/-/g, "");
}

/**
 * Shifts a YYYY-MM-DD Dhaka day key by `deltaDays` calendar days.
 */
export function shiftDhakaDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Converts a YYYY-MM-DD Dhaka calendar date to its UTC ISO start-of-day timestamp (00:00:00.000+06:00).
 */
export function getDhakaStartOfDayIso(dayKey: string): string {
  return new Date(`${dayKey}T00:00:00.000+06:00`).toISOString();
}

/**
 * Converts a YYYY-MM-DD Dhaka calendar date to its UTC ISO end-of-day timestamp (23:59:59.999+06:00).
 */
export function getDhakaEndOfDayIso(dayKey: string): string {
  return new Date(`${dayKey}T23:59:59.999+06:00`).toISOString();
}

/**
 * Parses either a date-only string ("YYYY-MM-DD" interpreted in Asia/Dhaka time)
 * or an ISO timestamp into a Date object.
 */
export function parseDhakaBoundaryDate(
  raw: string | null | undefined,
  boundary: "start" | "end",
): Date | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(
      boundary === "start"
        ? getDhakaStartOfDayIso(trimmed)
        : getDhakaEndOfDayIso(trimmed),
    );
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a YYYY-MM-DD day key as a compact label (e.g., "Dec 30").
 */
export function formatDhakaDayLabel(dayKey: string): string {
  const dt = new Date(`${dayKey}T12:00:00.000+06:00`);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: DHAKA_TIMEZONE,
    month: "short",
    day: "numeric",
  }).format(dt);
}
