/** What a shopper reads when a limit is reached. Every text ends with how long to wait. */
const REASONS = {
  bag: "That was a lot of changes in a short time.",
  order: "You have placed several orders in a short time.",
  track: "You have looked up many orders in a short time.",
  form: "You have sent this many times.",
  code: "You have asked for this several times. Please look in your messages first.",
  resetLink: "You have asked for this several times. Please look in your inbox and spam folder first.",
  wrongCode: "Too many wrong codes.",
  signIn: "This account is locked after too many wrong tries.",
  address: "Many people are using the shop from your internet connection right now.",
} as const;

export type LimitReason = keyof typeof REASONS;

/** The button beside the field for the SMS code. */
export const NEW_SMS_CODE = "Send a new code";

/** "40 seconds", "12 minutes", "2 hours". Rounded up, so nobody comes back too early. */
export function formatWait(seconds: number): string {
  const [count, unit] =
    seconds < 60
      ? [seconds, "second"]
      : seconds < 3600
        ? [Math.ceil(seconds / 60), "minute"]
        : [Math.ceil(seconds / 3600), "hour"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

export function limitText(reason: LimitReason, waitSeconds: number): string {
  return `${REASONS[reason]} Please try again in ${formatWait(waitSeconds)}.`;
}
