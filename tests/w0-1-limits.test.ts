import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq, gt, like } from "drizzle-orm";
import type { NextResponse } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDbForTests, getDb, getSqlite } from "@/db";
import {
  notificationLogs,
  orders,
  passwordResetTokens,
  productVariants,
  rateLimits,
  storeSettings,
  users,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { formatWait } from "@/lib/copy/limits";
import {
  consumePasswordResetToken,
  createPasswordResetToken,
  createSession,
  registerUser,
  resetRateLimitsForTests,
} from "@/lib/domain/auth";
import { getPublicStoreSettings } from "@/lib/domain/catalog-service";
import { hashCodOtp } from "@/lib/domain/cod-service";
import { issueGiftCard } from "@/lib/domain/promotions-service";
import { beginUserTotpSetup, confirmUserTotpSetup, generateTotpCode } from "@/lib/domain/totp";
import { GET as readSettings, PATCH as saveSettings } from "@/app/api/admin/settings/route";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { POST as forgotPassword } from "@/app/api/auth/forgot-password/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as setAuthenticator } from "@/app/api/auth/mfa/route";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";
import { DELETE as emptyBag, GET as openShop, POST as changeBag } from "@/app/api/cart/route";
import { POST as askTotal } from "@/app/api/checkout/quote/route";
import { POST as holdPieces } from "@/app/api/checkout/reserve/route";
import { POST as checkout } from "@/app/api/checkout/route";
import { POST as cancelOrder } from "@/app/api/orders/[orderNumber]/cancel/route";
import { POST as confirmCod } from "@/app/api/orders/[orderNumber]/confirm-cod/route";
import { POST as sendReturn } from "@/app/api/orders/[orderNumber]/return/route";
import { POST as trackOrder } from "@/app/api/orders/track/route";
import { POST as sendReview } from "@/app/api/products/[slug]/reviews/route";
import { POST as askStockAlert } from "@/app/api/products/[slug]/stock-alert/route";

// Each shopper has their own cookies, also when many of them ask at the same moment.
const jars = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<Map<string, string>>();
});

vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = jars.getStore() ?? new Map<string, string>();
    return {
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      set: (name: string, value: string) => void jar.set(name, value),
    };
  },
}));

/** Work that a route does after its answer. Next.js runs it by itself, here a test does. */
const afterAnswer = vi.hoisted(() => [] as (() => unknown)[]);

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
  after: (work: () => unknown) => void afterAnswer.push(work),
}));

const VISITOR_COOKIE = "drip4_visitor";
const OWNER = { email: "owner@drip4.test", password: "UniqueOwnerPass!2026" };
const testDbPath = path.join(os.tmpdir(), `drip4-w0-1-limits-${Date.now()}.db`);

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<NextResponse>;

interface Answer {
  status: number;
  // The routes answer with different shapes; each test checks the fields it needs.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

interface Browser {
  jar: Map<string, string>;
  send: (handler: Handler, body?: unknown, params?: Record<string, string>) => Promise<Answer>;
}

/** A browser that has never been here: no cookies yet. */
function newBrowser(headers: Record<string, string> = {}): Browser {
  const jar = new Map<string, string>();
  return {
    jar,
    send: (handler, body, params = {}) =>
      jars.run(jar, async () => {
        const response = await handler(
          new Request("http://shop.test/", {
            method: body === undefined ? "GET" : "POST",
            headers: { "content-type": "application/json", ...headers },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
          { params: Promise.resolve(params as never) },
        );
        for (const cookie of response.cookies.getAll()) jar.set(cookie.name, cookie.value);
        return { status: response.status, data: await response.json() };
      }),
  };
}

/** A shopper who has opened a page: the page asks for the bag, and gets the visitor cookie. */
async function newShopper(headers: Record<string, string> = {}): Promise<Browser> {
  const browser = newBrowser(headers);
  await browser.send(openShop);
  return browser;
}

let phonesUsed = 0;
function nextPhone(): string {
  phonesUsed += 1;
  return `017${10_000_000 + phonesUsed}`;
}

let variantIds: string[] = [];

async function order(
  shopper: Browser,
  phone = nextPhone(),
  extra: Record<string, unknown> = {},
): Promise<Answer> {
  await shopper.send(changeBag, {
    variantId: variantIds[phonesUsed % variantIds.length],
    quantity: 1,
  });
  return shopper.send(checkout, {
    customerName: "Rahim Uddin",
    customerPhone: phone,
    paymentMethodCode: "cod",
    idempotencyKey: crypto.randomUUID(),
    shippingAddress: {
      recipientName: "Rahim Uddin",
      phone,
      division: "Dhaka",
      district: "Dhaka",
      area: "Dhanmondi",
      streetAddress: "House 1, Road 2",
    },
    ...extra,
  });
}

const priceCheck = (shopper: Browser, extra: Record<string, unknown> = {}) =>
  shopper.send(askTotal, {
    shippingAddress: { district: "Dhaka", area: "Dhanmondi" },
    ...extra,
  });

const lookUp = (browser: Browser) =>
  browser.send(trackOrder, { orderNumber: "D4-NOT-HERE", contact: "01700000000" });

/** Puts a code on the order that the test knows. */
function sendSmsCode(placed: Answer, code: string): void {
  getDb()
    .update(orders)
    .set({
      codOtpHash: hashCodOtp(code),
      codOtpExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    })
    .where(eq(orders.id, placed.data.order.id))
    .run();
}

const askCode = async (placed: Answer) =>
  (await newShopper()).send(
    confirmCod,
    { key: placed.data.accessKey, action: "send_otp" },
    { orderNumber: placed.data.order.orderNumber },
  );

const enterCode = async (placed: Answer, code: string) =>
  (await newShopper()).send(
    confirmCod,
    { key: placed.data.accessKey, action: "verify_otp", code },
    { orderNumber: placed.data.order.orderNumber },
  );

async function repeat(count: number, action: (n: number) => Promise<Answer>): Promise<number[]> {
  const statuses: number[] = [];
  for (let n = 0; n < count; n += 1) statuses.push((await action(n)).status);
  return statuses;
}

const times = (count: number, status: number) => Array<number>(count).fill(status);

function minutesPass(minutes: number): void {
  vi.setSystemTime(Date.now() + minutes * 60_000);
}

function setSetting(key: string, value: string): void {
  const updatedAt = new Date().toISOString();
  getDb()
    .insert(storeSettings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: storeSettings.key, set: { value, updatedAt } })
    .run();
}

function ownerBrowser(): Browser {
  const owner = getDb().select().from(users).where(eq(users.email, OWNER.email)).get()!;
  const browser = newBrowser();
  browser.jar.set("drip4_session", createSession(owner.id).rawToken);
  return browser;
}

describe("W0.1 Limits count each shopper, not the whole shop", () => {
  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    process.env.AUTH_SECRET = "unit-test-only-auth-secret-32-chars-minimum-0001";
    process.env.APP_ENV = "test";
    closeDbForTests();
    seedDatabase({ ownerEmail: OWNER.email, ownerPassword: OWNER.password });
    variantIds = getDb()
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(eq(productVariants.isActive, true), gt(productVariants.stockQuantity, 0)))
      .all()
      .map((row) => row.id);
  });

  beforeEach(() => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUST_PROXY", "false");
    // The clock stands still, so "in the same minute" is exactly that.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T06:00:00Z") });
    resetRateLimitsForTests();
    afterAnswer.length = 0;
    const db = getDb();
    db.update(productVariants).set({ stockQuantity: 100 }).run();
    db.update(users).set({ failedLogins: 0, lockedUntil: null }).run();
    db.delete(storeSettings).where(like(storeSettings.key, "limit%")).run();
    setSetting("cod_max_open_orders", "3");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  afterAll(() => {
    closeDbForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${testDbPath}${suffix}`, { force: true });
    }
  });

  describe("placing an order", () => {
    it("lets 50 shoppers with different phones order in the same minute", async () => {
      const shoppers = await Promise.all(Array.from({ length: 50 }, () => newShopper()));
      const answers = await Promise.all(shoppers.map((shopper) => order(shopper, nextPhone())));

      const placed = answers.filter((answer) => answer.status === 201).length;
      const refused = answers.filter((answer) => answer.status === 429).length;
      expect({ placed, refused }).toEqual({ placed: 50, refused: 0 });
    });

    it("stops one shopper after 5 orders in 10 minutes, and nobody else", async () => {
      const shopper = await newShopper();
      expect(await repeat(5, () => order(shopper))).toEqual(times(5, 201));

      const sixth = await order(shopper);
      expect(sixth.status).toBe(429);
      expect(sixth.data.error).toMatch(/try again in 10 minutes\./i);
      expect((await order(await newShopper())).status).toBe(201);

      minutesPass(10);
      expect((await order(shopper)).status).toBe(201);
    });

    it("stops one phone number after 5 orders in an hour, on any browser and however it is typed", async () => {
      setSetting("cod_max_open_orders", "20");
      const phone = nextPhone();
      expect(await repeat(5, async () => order(await newShopper(), phone))).toEqual(times(5, 201));

      const typedAnotherWay = `+880 ${phone.slice(1, 5)}-${phone.slice(5)}`;
      const sixth = await order(await newShopper(), typedAnotherWay);
      expect(sixth.status).toBe(429);
      expect(sixth.data.error).toMatch(/try again in 1 hour\./i);
      expect((await order(await newShopper())).status).toBe(201);

      minutesPass(60);
      expect((await order(await newShopper(), phone)).status).toBe(201);
    });

    it("does not count a try that did not become an order", async () => {
      const shopper = await newShopper();
      expect(
        await repeat(8, () => order(shopper, nextPhone(), { expectedTotalMinor: 1 })),
      ).toEqual(times(8, 409));
      expect(await repeat(6, () => order(shopper))).toEqual([...times(5, 201), 429]);
    });

    it("still limits tries that fail, so nobody can hammer the checkout", async () => {
      setSetting("limit_bag_visitor", "10");
      const shopper = await newShopper();
      const failingOrder = () =>
        shopper.send(checkout, { customerName: "Rahim Uddin", customerPhone: "not a phone" });
      expect(await repeat(11, failingOrder)).toEqual([...times(10, 400), 429]);
    });

    it("does not count the same order sent twice", async () => {
      setSetting("limit_order_visitor", "2");
      const shopper = await newShopper();
      const sameOrder = { idempotencyKey: crypto.randomUUID() };
      expect(await repeat(3, () => order(shopper, "01722222222", sameOrder))).toEqual([201, 200, 200]);
      expect(await repeat(2, () => order(shopper))).toEqual([201, 429]);
    });

    it("keeps a ceiling for all orders from one address", async () => {
      setSetting("limit_order_address", "2");
      expect(await repeat(3, async () => order(await newShopper()))).toEqual([201, 201, 429]);
    });

    it("makes one order when a shopper taps twice at the same moment", async () => {
      const shopper = await newShopper();
      await shopper.send(changeBag, { variantId: variantIds[0], quantity: 1 });
      const tap = () =>
        shopper.send(checkout, {
          customerName: "Rahim Uddin",
          customerPhone: "01711111111",
          paymentMethodCode: "cod",
          shippingAddress: {
            recipientName: "Rahim Uddin",
            phone: "01711111111",
            division: "Dhaka",
            district: "Dhaka",
            area: "Dhanmondi",
            streetAddress: "House 1, Road 2",
          },
        });
      const answers = await Promise.all([tap(), tap()]);
      expect(answers.map((answer) => answer.status).sort()).toEqual([201, 400]);
    });
  });

  describe("the visitor cookie and the network address", () => {
    it("gives each browser one signed id and keeps it", async () => {
      const shopper = await newShopper();
      const first = shopper.jar.get(VISITOR_COOKIE);
      expect(first).toMatch(/^[0-9a-f]{32}\.[0-9a-f]{64}$/);
      await shopper.send(openShop);
      expect(shopper.jar.get(VISITOR_COOKIE)).toBe(first);
      expect((await newShopper()).jar.get(VISITOR_COOKIE)).not.toBe(first);
    });

    it("treats a made-up cookie as no cookie, also with a signature copied from a real one", async () => {
      const [, realSignature] = (await newShopper()).jar.get(VISITOR_COOKIE)!.split(".");
      const withFalseCookie = (n: number) => {
        const browser = newBrowser();
        browser.jar.set(VISITOR_COOKIE, `${"a".repeat(30)}${10 + n}.${realSignature}`);
        return lookUp(browser);
      };
      // Without a real cookie all of them share one tenth of the 300 look-ups for one address.
      expect(await repeat(31, withFalseCookie)).toEqual([...times(30, 404), 429]);
    });

    const hosts = [
      {
        host: "a server with no proxy in front",
        env: {},
        knowsAddress: false,
        // Every header is the caller's own.
        arrives: (_real: string, fake: string) => ({
          "x-forwarded-for": fake,
          "x-real-ip": fake,
          "x-vercel-forwarded-for": fake,
        }),
      },
      {
        host: "your own server behind one proxy",
        env: { TRUST_PROXY: "true" },
        knowsAddress: true,
        // The proxy adds the real address at the end.
        arrives: (real: string, fake: string) => ({
          "x-forwarded-for": `${fake}, ${real}`,
          "x-real-ip": fake,
          "x-vercel-forwarded-for": fake,
        }),
      },
      {
        host: "Vercel",
        env: { VERCEL: "1" },
        knowsAddress: true,
        // Vercel writes this header itself on every request.
        arrives: (real: string, fake: string) => ({
          "x-forwarded-for": fake,
          "x-real-ip": fake,
          "x-vercel-forwarded-for": real,
        }),
      },
    ];

    it.each(hosts)("a false address header gains nothing on $host", async (row) => {
      for (const [name, value] of Object.entries(row.env)) vi.stubEnv(name, value);
      const callFrom = (real: string, n: number) =>
        lookUp(newBrowser(row.arrives(real, `203.0.113.${n}`)));

      expect(await repeat(31, (n) => callFrom("198.51.100.7", n))).toEqual([
        ...times(30, 404),
        429,
      ]);
      const neighbour = await callFrom("198.51.100.8", 99);
      expect(neighbour.status).toBe(row.knowsAddress ? 404 : 429);
    });

    it("counts one IPv6 home line as one address, whatever its last part is", async () => {
      vi.stubEnv("TRUST_PROXY", "true");
      const callFrom = (address: string) => lookUp(newBrowser({ "x-forwarded-for": address }));

      expect(await repeat(31, (n) => callFrom(`2001:db8:5:7::${n + 1}`))).toEqual([
        ...times(30, 404),
        429,
      ]);
      expect((await callFrom("2001:0db8:0005:0007:ffff:0:0:1")).status).toBe(429);
      expect((await callFrom("2001:db8:5:8::1")).status).toBe(404);
      expect((await callFrom("::ffff:198.51.100.7")).status).toBe(404);
    });

    it("keeps a ceiling for all browsers behind one address", async () => {
      setSetting("limit_track_address", "40");
      const statuses = await repeat(41, async () => lookUp(await newShopper()));
      expect(statuses).toEqual([...times(40, 404), 429]);
      const refused = await lookUp(await newShopper());
      expect(refused.data.error).toMatch(/internet connection.*try again in 1 minute\./i);
    });

    it("a refused shopper does not use up what the neighbours share", async () => {
      const greedy = await newShopper();
      const statuses = await repeat(400, () => lookUp(greedy));
      expect(statuses.filter((status) => status === 404)).toHaveLength(20);
      expect((await lookUp(await newShopper())).status).toBe(404);
    });
  });

  describe("the other limits of the table", () => {
    it("bag changes and price checks: 60 a minute, each with its own count", async () => {
      const shopper = await newShopper();
      const addOne = () => shopper.send(changeBag, { variantId: variantIds[0], quantity: 1 });
      expect(await repeat(61, addOne)).toEqual([...times(60, 200), 429]);
      expect(await repeat(61, () => priceCheck(shopper))).toEqual([...times(60, 200), 429]);
      minutesPass(1);
      expect((await addOne()).status).toBe(200);
    });

    it("SMS codes: 3 in 15 minutes and 10 a day for one phone, on any order", async () => {
      const phone = nextPhone();
      const first = await order(await newShopper(), phone);
      const second = await order(await newShopper(), phone);
      const askCode = async (n: number) => {
        const { order: placed, accessKey } = (n % 2 ? second : first).data;
        const params = { orderNumber: placed.orderNumber };
        return (await newShopper()).send(confirmCod, { key: accessKey, action: "send_otp" }, params);
      };
      const sent = () =>
        getDb()
          .select()
          .from(notificationLogs)
          .where(and(eq(notificationLogs.eventKey, "cod_otp"), eq(notificationLogs.recipient, phone)))
          .all().length;

      expect(await repeat(4, askCode)).toEqual([...times(3, 200), 429]);
      expect(sent()).toBe(3);
      minutesPass(15);
      expect(await repeat(4, askCode)).toEqual([...times(3, 200), 429]);
      minutesPass(15);
      expect(await repeat(4, askCode)).toEqual([...times(3, 200), 429]);
      minutesPass(15);
      expect(await repeat(2, askCode)).toEqual([200, 429]);
      expect(sent()).toBe(10);
    });

    it("SMS codes: a code that was not sent is not counted", async () => {
      const phone = nextPhone();
      const confirmed = await order(await newShopper(), phone);
      const waiting = await order(await newShopper(), phone);
      getDb()
        .update(orders)
        .set({ status: "processing" })
        .where(eq(orders.id, confirmed.data.order.id))
        .run();

      expect(await repeat(4, () => askCode(confirmed))).toEqual(times(4, 400));
      expect((await askCode(waiting)).status).toBe(200);
    });

    it("SMS codes: a new code counts, also when an error comes after it", async () => {
      const placed = await order(await newShopper());
      await new Promise((resolve) => setTimeout(resolve, 20)); // The order's own messages are written first.
      getSqlite().exec(
        "create temp trigger log_full before insert on notification_logs begin select raise(abort, 'full'); end",
      );
      const answers = await repeat(4, () => askCode(placed));
      getSqlite().exec("drop trigger log_full");
      expect(answers).toEqual([...times(3, 409), 429]);
    });

    it.each([
      { wrongGuesses: 4, answer: 200 },
      { wrongGuesses: 5, answer: 429 },
    ])(
      "SMS codes: the right code after $wrongGuesses wrong ones gives $answer",
      async ({ wrongGuesses, answer }) => {
        const placed = await order(await newShopper());
        sendSmsCode(placed, "123456");
        expect(await repeat(wrongGuesses, () => enterCode(placed, "000000"))).toEqual(
          times(wrongGuesses, 400),
        );
        expect((await enterCode(placed, "123456")).status).toBe(answer);
      },
    );

    it("SMS codes: a new code gives new tries", async () => {
      const placed = await order(await newShopper());
      sendSmsCode(placed, "123456");
      expect(await repeat(6, () => enterCode(placed, "000000"))).toEqual([...times(5, 400), 429]);
      minutesPass(1);
      sendSmsCode(placed, "654321");
      expect((await enterCode(placed, "654321")).status).toBe(200);
    });

    it("SMS codes: a short sign-in wait gives no extra tries for the same code", async () => {
      setSetting("limit_signin_wait_minutes", "1");
      const placed = await order(await newShopper());
      sendSmsCode(placed, "123456");
      expect(await repeat(5, () => enterCode(placed, "000000"))).toEqual(times(5, 400));
      minutesPass(1);
      expect((await enterCode(placed, "123456")).status).toBe(429);
    });

    it("gift cards: wrong codes have a low ceiling, a right code is not counted", async () => {
      setSetting("limit_signin_address", "10");
      const card = issueGiftCard({ initialBalanceMinor: 100_000 });
      const tryCard = async (giftCardCode: string) => {
        const shopper = await newShopper();
        await shopper.send(changeBag, { variantId: variantIds[0], quantity: 1 });
        return priceCheck(shopper, { giftCardCode });
      };
      expect(await repeat(12, () => tryCard(card.code))).toEqual(times(12, 200));
      expect((await tryCard("D4GC-0000-0000")).data.error).toMatch(/gift card.*invalid/i);
      minutesPass(1);
      expect(await repeat(11, (n) => tryCard(`D4GC-0000-${n}`))).toEqual([...times(10, 400), 429]);
    });

    it("gift cards: an order that fails for another reason is not a wrong code", async () => {
      setSetting("limit_signin_address", "2");
      const shopper = await newShopper();
      const { code } = issueGiftCard({ initialBalanceMinor: 1_000 });
      const oldTotal = { giftCardCode: code, expectedTotalMinor: 1 };
      expect(await repeat(4, () => order(shopper, nextPhone(), oldTotal))).toEqual(times(4, 409));
      expect((await order(shopper, nextPhone(), { giftCardCode: code })).status).toBe(201);
    });

    it("password emails: a stranger cannot use up somebody's links for the rest of the day", async () => {
      const ask = async () => (await newShopper()).send(forgotPassword, { email: OWNER.email });
      for (let round = 0; round < 5; round += 1) {
        expect(await repeat(4, ask)).toEqual([...times(3, 200), 429]);
        minutesPass(15);
      }
    });

    it("password emails: 3 in 15 minutes for one address, with the same answer for an unknown one", async () => {
      const ask = async (email: string) => (await newShopper()).send(forgotPassword, { email });
      expect(await repeat(4, () => ask(OWNER.email))).toEqual([...times(3, 200), 429]);
      expect(await repeat(4, () => ask("nobody@drip4.test"))).toEqual([...times(3, 200), 429]);
      expect((await ask("Owner@Drip4.test")).status).toBe(429);
      expect((await ask("somebody-else@drip4.test")).status).toBe(200);
    });

    it("password emails: the answer comes before the account is looked up, so its time tells nothing", async () => {
      vi.stubEnv("RESEND_API_KEY", "test-only");
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
      vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "shop.example.com");
      const emailCompany = vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));
      const links = () => getDb().select().from(passwordResetTokens).all().length;
      const linksBefore = links();
      const ask = async (email: string) =>
        Promise.race([
          newBrowser().send(forgotPassword, { email }),
          new Promise((resolve) => setTimeout(resolve, 1_000, "still waiting for the email company")),
        ]);

      expect(await ask(OWNER.email)).toMatchObject({ status: 200 });
      expect(await ask("nobody@drip4.test")).toMatchObject({ status: 200 });
      expect(links()).toBe(linksBefore);

      emailCompany.mockResolvedValue(new Response("{}"));
      for (const work of afterAnswer) await work();
      expect(links()).toBe(linksBefore + 1);
      expect(emailCompany).toHaveBeenCalledTimes(1);
      expect(String(emailCompany.mock.calls[0][1]?.body)).toContain(
        "https://shop.example.com/account?resetToken=",
      );
      emailCompany.mockRestore();
    });

    it("sign-in: 5 wrong tries, then a wait of 15 minutes, then 5 new tries", async () => {
      const signIn = async (password: string) =>
        (await newShopper()).send(login, { email: OWNER.email, password });
      expect(await repeat(5, () => signIn("WrongPass!9999"))).toEqual([...times(4, 401), 429]);

      const duringWait = await signIn(OWNER.password);
      expect(duringWait.status).toBe(429);
      expect(duringWait.data.error).toMatch(/try again in 15 minutes\./i);

      minutesPass(15);
      expect(await repeat(4, () => signIn("WrongPass!9999"))).toEqual(times(4, 401));
      expect((await signIn(OWNER.password)).status).toBe(200);
    });

    it("two-step codes: 30 wrong ones in a day, also when the password is reset in between", async () => {
      const email = "manager@drip4.test";
      const account = { email, fullName: "Karim Mia", role: "store_manager" as const };
      let password = "StaffPass!2026";
      const { id } = registerUser({ ...account, password });
      const { secret } = beginUserTotpSetup(id);
      confirmUserTotpSetup(id, generateTotpCode(secret));
      const signIn = async (totpCode: string) =>
        (await newShopper()).send(login, { email, password, totpCode });

      // A right code is not counted and does not start the 24 hours.
      expect((await signIn(generateTotpCode(secret))).status).toBe(200);
      minutesPass(23 * 60);
      for (let round = 0; round < 6; round += 1) {
        expect(await repeat(5, () => signIn("000000"))).toEqual([...times(4, 401), 429]);
        minutesPass(15);
      }
      password = "NewStaffPass!2026";
      consumePasswordResetToken(createPasswordResetToken(email)!.rawToken, password);

      const refused = await signIn(generateTotpCode(secret));
      expect(refused.status).toBe(429);
      expect(refused.data.error).toMatch(/too many wrong codes.*try again in 23 hours/i);
      minutesPass(23 * 60);
      expect((await signIn(generateTotpCode(secret))).status).toBe(200);
    });

    it("a stolen session cannot guess the current password", async () => {
      registerUser({
        email: "buyer@drip4.test",
        password: "RightPass!2026",
        fullName: "Karim Mia",
        role: "customer",
      });
      const browser = await newShopper();
      await browser.send(login, { email: "buyer@drip4.test", password: "RightPass!2026" });
      const guess = (currentPassword: string) =>
        browser.send(changePassword, { currentPassword, newPassword: "BrandNew!2026" });
      expect(await repeat(5, () => guess("WrongPass!9999"))).toEqual([...times(4, 400), 429]);
      expect((await guess("RightPass!2026")).status).toBe(429);
    });

    it("order look-ups: 20 a minute", async () => {
      const shopper = await newShopper();
      expect(await repeat(21, () => lookUp(shopper))).toEqual([...times(20, 404), 429]);
      minutesPass(1);
      expect((await lookUp(shopper)).status).toBe(404);
    });

    it.each([
      {
        name: "reviews",
        handler: sendReview as Handler,
        body: () => ({ authorName: "Rahim", authorEmail: "r@x.test", rating: 9, body: "Nice!!" }),
      },
      {
        name: "stock alerts",
        handler: askStockAlert as Handler,
        body: () => ({ variantId: "none", contact: "01700000000", consent: true }),
      },
      {
        name: "new accounts",
        handler: register as Handler,
        body: () => ({ email: "not-an-email", password: "x", fullName: "R" }),
      },
    ])("$name: 10 an hour", async ({ handler, body }) => {
      const shopper = await newShopper();
      const slug = getDb().query.products.findFirst({ columns: { slug: true } }).sync()!.slug;
      const send = () => shopper.send(handler, body(), { slug });
      const first = await repeat(10, send);
      expect(first).not.toContain(429);
      const refused = await send();
      expect(refused.status).toBe(429);
      expect(refused.data.error).toMatch(/try again in 1 hour\./i);
      minutesPass(60);
      expect((await send()).status).not.toBe(429);
    });
  });

  it.each([
    { name: "emptying the bag", handler: emptyBag, limit: "limit_bag_visitor", body: undefined },
    { name: "holding pieces", handler: holdPieces, limit: "limit_bag_visitor", body: {} },
    { name: "cancelling an order", handler: cancelOrder, limit: "limit_track_visitor", body: {} },
    { name: "a return", handler: sendReturn, limit: "limit_form_visitor", body: {} },
    { name: "signing in", handler: login, limit: "limit_signin_address", body: {} },
    { name: "a new password", handler: resetPassword, limit: "limit_signin_address", body: {} },
    { name: "changing the password", handler: changePassword, limit: "limit_signin_address", body: {} },
    { name: "the authenticator", handler: setAuthenticator, limit: "limit_signin_address", body: {} },
  ])("$name has its own limit", async ({ handler, limit, body }) => {
    setSetting(limit, "2");
    const owner = ownerBrowser();
    await owner.send(openShop);
    const send = () => owner.send(handler as Handler, body, { orderNumber: "D4-NOT-HERE" });
    expect(await repeat(2, send)).not.toContain(429);
    expect((await send()).status).toBe(429);
  });

  it("links in order messages use the address that Vercel gives the shop", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "shop.example.com");
    const placed = await order(await newShopper());
    await new Promise((resolve) => setTimeout(resolve, 20)); // The message is written after the answer.
    const message = getDb()
      .select()
      .from(notificationLogs)
      .where(
        and(
          eq(notificationLogs.eventKey, "order_placed"),
          eq(notificationLogs.referenceId, placed.data.order.id),
        ),
      )
      .get();
    expect(message?.bodyPreview).toContain("https://shop.example.com/orders/");
  });

  describe("the numbers are settings", () => {
    it("saves back everything the settings screen loaded, and uses a new number at once", async () => {
      const owner = ownerBrowser();
      const loaded = await owner.send(readSettings);
      const saved = await owner.send(saveSettings as Handler, {
        store: { ...loaded.data.store, limit_order_visitor: "2" },
      });
      expect(saved).toEqual({ status: 200, data: { ok: true } });

      const shopper = await newShopper();
      expect(await repeat(3, () => order(shopper))).toEqual([201, 201, 429]);
    });

    it.each(["0", "-1", "1.5", "", "many", "1000000000"])("refuses %j as a limit", async (value) => {
      const saved = await ownerBrowser().send(saveSettings as Handler, {
        store: { limit_order_visitor: value },
      });
      expect(saved.status).toBe(400);
      expect(saved.data.error).toMatch(/whole number from 1 to/i);
    });

    it.each(["abc", "0", "-5", "1.5"])("refuses %j as the value of a loyalty point", async (value) => {
      const saved = await ownerBrowser().send(saveSettings as Handler, {
        store: { loyalty_point_value_minor: value },
      });
      expect(saved.status).toBe(400);
    });

    it("falls back to the standard number when the saved one is broken", async () => {
      setSetting("limit_order_visitor", "oops");
      const shopper = await newShopper();
      expect(await repeat(6, () => order(shopper))).toEqual([...times(5, 201), 429]);
    });

    it("keeps no phone number, email or network address in the counters", async () => {
      vi.stubEnv("TRUST_PROXY", "true");
      const shopper = await newShopper({ "x-forwarded-for": "198.51.100.7" });
      const phone = nextPhone();
      expect((await order(shopper, phone)).status).toBe(201);
      expect((await shopper.send(forgotPassword, { email: OWNER.email })).status).toBe(200);
      const saved = JSON.stringify(getDb().select().from(rateLimits).all());
      expect(saved).toContain("order:person:");
      for (const personal of [phone, OWNER.email, "198.51.100.7"]) {
        expect(saved).not.toContain(personal);
      }
    });

    it.each([
      [1, "1 second"],
      [59, "59 seconds"],
      [60, "1 minute"],
      [61, "2 minutes"],
      [3_600, "1 hour"],
      [3_601, "2 hours"],
    ])("writes a wait of %i seconds as %j", (seconds, text) => {
      expect(formatWait(seconds)).toBe(text);
    });

    it("does not show the limits to shoppers", () => {
      setSetting("limit_order_visitor", "7");
      const shown = Object.keys(getPublicStoreSettings());
      expect(shown).toContain("store_name");
      expect(shown.filter((key) => key.startsWith("limit"))).toEqual([]);
    });
  });
});
