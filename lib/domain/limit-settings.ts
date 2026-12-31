/**
 * The numbers behind every limit. Staff change them on the settings screen, in this order.
 * No server code here: the screen, the check on save and the limiter all read this one list.
 */
interface LimitSetting {
  label: string;
  help: string;
  standard: number;
  max: number;
  /** True for the ceilings that all shoppers behind one internet connection share. */
  shared?: boolean;
}

const SETTINGS = {
  limit_order_visitor: {
    label: "Orders by one shopper in 10 minutes",
    help: "With 5, the fifth order goes through and the sixth has to wait.",
    standard: 5,
    max: 1_000,
  },
  limit_order_phone: {
    label: "Orders with one phone number in 1 hour",
    help: "Counts the number on the order, also when the shopper changes device.",
    standard: 5,
    max: 1_000,
  },
  limit_code_person: {
    label: "Codes to one person in 15 minutes",
    help: "SMS codes for cash on delivery, and emails to reset a password.",
    standard: 3,
    max: 20,
  },
  limit_code_person_day: {
    label: "SMS codes to one person in 1 day",
    help: "Protects your SMS balance, and people who never asked for a code.",
    standard: 10,
    max: 50,
  },
  limit_signin_tries: {
    label: "Wrong passwords before an account is locked",
    help: "With 5, the fifth wrong one locks it. Each SMS code gets the same number of tries.",
    standard: 5,
    max: 20,
  },
  limit_signin_wait_minutes: {
    label: "Minutes an account stays locked",
    help: "With 15, the person can try again after 15 minutes.",
    standard: 15,
    max: 60,
  },
  limit_bag_visitor: {
    label: "Bag changes by one shopper in 1 minute",
    help: "60 is one each second. Price checks at checkout get the same number.",
    standard: 60,
    max: 10_000,
  },
  limit_track_visitor: {
    label: "Order look-ups by one shopper in 1 minute",
    help: "Tracking, cancelling and confirming an order. 20 means 20 of each.",
    standard: 20,
    max: 10_000,
  },
  limit_form_visitor: {
    label: "Forms sent by one shopper in 1 hour",
    help: "Reviews, returns, sign-ups and stock alerts. 10 means 10 of each.",
    standard: 10,
    max: 1_000,
  },
  limit_order_address: {
    label: "Orders in 1 minute",
    help: "With 100, the next order from this connection waits for the next minute.",
    standard: 100,
    max: 100_000,
    shared: true,
  },
  limit_code_address: {
    label: "Codes in 1 minute",
    help: "SMS codes for cash on delivery, and emails to reset a password.",
    standard: 60,
    max: 1_000,
    shared: true,
  },
  limit_signin_address: {
    label: "Sign-in tries in 1 minute",
    help: "Wrong gift card codes get the same number.",
    standard: 100,
    max: 1_000,
    shared: true,
  },
  limit_bag_address: {
    label: "Bag changes in 1 minute",
    help: "Price checks at checkout get the same number.",
    standard: 1_200,
    max: 100_000,
    shared: true,
  },
  limit_track_address: {
    label: "Order look-ups in 1 minute",
    help: "Tracking, cancelling and confirming an order. 300 means 300 of each.",
    standard: 300,
    max: 100_000,
    shared: true,
  },
  limit_form_address: {
    label: "Forms sent in 1 hour",
    help: "Reviews, returns, sign-ups and stock alerts. 100 means 100 of each.",
    standard: 100,
    max: 100_000,
    shared: true,
  },
} as const satisfies Record<string, LimitSetting>;

export type LimitKey = keyof typeof SETTINGS;

export const LIMIT_SETTINGS: Record<LimitKey, LimitSetting> = SETTINGS;
export const LIMIT_KEYS = Object.keys(SETTINGS) as LimitKey[];

export function isLimitKey(key: string): key is LimitKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The saved text as a usable number, or null when it is missing or out of range. */
export function parseLimit(key: LimitKey, saved: string | undefined): number | null {
  const value = Number(saved);
  const isUsable = Number.isInteger(value) && value >= 1 && value <= LIMIT_SETTINGS[key].max;
  return isUsable ? value : null;
}
