import crypto from "node:crypto";
import { isIPv6 } from "node:net";
import { cookies } from "next/headers";
import { getSqlite } from "@/db";
import { limitText, type LimitReason } from "@/lib/copy/limits";
import {
  AuthError,
  checkRateLimit,
  getLimit,
  giveBackRateLimit,
  hashToken,
} from "@/lib/domain/auth";
import type { LimitKey } from "@/lib/domain/limit-settings";
import { findGiftCard } from "@/lib/domain/promotions-service";
import { isProductionRuntime } from "@/lib/env";
import { getClientIp } from "@/lib/http/request";

const VISITOR_COOKIE_NAME = "drip4_visitor";
const VISITOR_COOKIE_SECONDS = 60 * 60 * 24 * 30;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Requests without a visitor cookie share one tenth of what their network address may do. */
const NO_COOKIE_DIVISOR = 10;

type Count = readonly [limit: LimitKey, windowMs: number];
type RuleName = Exclude<LimitReason, "address" | "wrongCode">;

interface LimitRule {
  /** One phone number or email address, on any device. */
  person?: readonly Count[];
  visitor?: Count;
  /** Phone companies put many customers behind one address, so this one is high. */
  address: Count;
}

const RULES: Record<RuleName, LimitRule> = {
  bag: { visitor: ["limit_bag_visitor", MINUTE], address: ["limit_bag_address", MINUTE] },
  order: {
    person: [["limit_order_phone", HOUR]],
    visitor: ["limit_order_visitor", 10 * MINUTE],
    address: ["limit_order_address", MINUTE],
  },
  code: {
    person: [
      ["limit_code_person_day", DAY],
      ["limit_code_person", 15 * MINUTE],
    ],
    address: ["limit_code_address", MINUTE],
  },
  // No count per day here: a stranger could use it up, and a locked-out owner would get no link until tomorrow.
  // When this one is full, a link that works for 30 minutes was sent less than 15 minutes ago.
  resetLink: {
    person: [["limit_code_person", 15 * MINUTE]],
    address: ["limit_code_address", MINUTE],
  },
  // Wrong passwords are counted on the account itself: see countWrongTry() in lib/domain/auth.ts.
  signIn: { address: ["limit_signin_address", MINUTE] },
  track: { visitor: ["limit_track_visitor", MINUTE], address: ["limit_track_address", MINUTE] },
  form: { visitor: ["limit_form_visitor", HOUR], address: ["limit_form_address", HOUR] },
};

function signVisitorId(id: string): string {
  return hashToken(`visitor:${id}`);
}

/**
 * The id in this browser's signed cookie. A browser without a good one gets a new cookie
 * and null, so this one request is counted by its network address.
 */
export async function ensureVisitorId(): Promise<string | null> {
  const jar = await cookies();
  const [id = "", signature = ""] = jar.get(VISITOR_COOKIE_NAME)?.value.split(".") ?? [];
  const given = Buffer.from(signature);
  const expected = Buffer.from(signVisitorId(id));
  if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return id;

  const newId = crypto.randomBytes(16).toString("hex");
  jar.set(VISITOR_COOKIE_NAME, `${newId}.${signVisitorId(newId)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProductionRuntime(),
    path: "/",
    maxAge: VISITOR_COOKIE_SECONDS,
  });
  return null;
}

/** One home or phone line owns a whole /64 block of IPv6 addresses, so a block counts as one. */
function addressGroup(address: string): string {
  const mappedIpv4 = /^::ffff:([\d.]+)$/i.exec(address)?.[1];
  if (mappedIpv4) return mappedIpv4;
  if (!isIPv6(address)) return address;
  const [left = [], right = []] = address.split("::").map((half) => half.split(":").filter(Boolean));
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right]
    .slice(0, 4)
    .map((part) => parseInt(part, 16))
    .join(":");
}

/**
 * Counts one action, and stops the request with a 429 when a limit is reached.
 * Every action has its own count, so changing the bag does not use up the price checks.
 * Returns a function that takes the count back, for work that did not go through.
 */
export async function takeLimit(
  request: Request,
  rule: RuleName,
  action: string,
  person = "",
): Promise<() => void> {
  const { person: personCounts = [], visitor, address } = RULES[rule];
  const visitorId = visitor ? await ensureVisitorId() : null;
  const from = hashToken(addressGroup(getClientIp(request)));
  const ceiling = getLimit(address[0]);
  const taken: string[] = [];

  const take = (who: string, max: number, windowMs: number, reason: LimitReason) => {
    const key = `${action}:${who}`;
    const { allowed, retryAfterSec } = checkRateLimit(key, max, windowMs);
    if (!allowed) throw new AuthError(limitText(reason, retryAfterSec), 429);
    taken.push(key);
  };

  // All or nothing: a refused request is counted nowhere, so it cannot use up the neighbours' share.
  getSqlite()
    .transaction(() => {
      for (const [limit, windowMs] of personCounts) {
        take(`person:${windowMs}:${hashToken(person)}`, getLimit(limit), windowMs, rule);
      }
      if (visitor && visitorId) {
        take(`visitor:${visitorId}`, getLimit(visitor[0]), visitor[1], rule);
      } else if (visitor) {
        const share = Math.max(1, Math.floor(ceiling / NO_COOKIE_DIVISOR));
        take(`no-cookie:${from}`, share, address[1], "address");
      }
      take(`address:${from}`, ceiling, address[1], "address");
    })
    .immediate();

  return () => giveBackRateLimit(taken);
}

/**
 * A gift card code is worth money, so guesses are limited like sign-ins. A code that exists is not counted.
 * This only counts: the price check or the order says what is wrong with a card.
 */
export async function limitGiftCardGuesses(
  request: Request,
  giftCardCode: string | null | undefined,
): Promise<void> {
  if (!giftCardCode?.trim()) return;
  const giveBack = await takeLimit(request, "signIn", "gift_card");
  if (findGiftCard(giftCardCode)) giveBack();
}
