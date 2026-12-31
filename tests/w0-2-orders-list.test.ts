import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDbForTests, getDb, getSqlite } from "@/db";
import { orderItems, orders, users } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { createSession, registerUser } from "@/lib/domain/auth";
import { GET as listOrders } from "@/app/api/admin/orders/route";

const jar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const OWNER = { email: "owner@drip4.test", password: "UniqueOwnerPass!2026" };
const testDbPath = path.join(os.tmpdir(), `drip4-w0-2-orders-list-${Date.now()}.db`);

interface ListedOrder {
  id: string;
  orderNumber: string;
  itemCount: number;
}

interface Answer {
  status: number;
  orders: ListedOrder[];
  hasMore: boolean;
  milliseconds: number;
  bytes: number;
}

async function list(query: Record<string, string> = {}): Promise<Answer> {
  const started = performance.now();
  const response = await listOrders(
    new Request(`http://shop.test/api/admin/orders?${new URLSearchParams(query)}`),
  );
  const body = await response.text();
  const milliseconds = performance.now() - started;
  return {
    ...(JSON.parse(body) as Pick<Answer, "orders" | "hasMore">),
    status: response.status,
    milliseconds,
    bytes: Buffer.byteLength(body),
  };
}

const numbers = (answer: Answer): string[] => answer.orders.map((order) => order.orderNumber);

function signInAs(email: string): void {
  const user = getDb().select().from(users).where(eq(users.email, email)).get()!;
  jar.set("drip4_session", createSession(user.id).rawToken);
}

function addOrder(orderNumber: string, values: Partial<typeof orders.$inferInsert> = {}): void {
  const createdAt = values.createdAt ?? "2026-12-31T06:00:00.000Z";
  getDb()
    .insert(orders)
    .values({
      id: `id-${orderNumber}`,
      orderNumber,
      customerEmail: "buyer@mail.test",
      customerName: "Karim Mia",
      customerPhone: "01711111111",
      status: "processing",
      paymentMethodCode: "cod",
      paymentMethodName: "Cash on delivery",
      shippingMethodName: "Inside Dhaka",
      shippingAddressJson: JSON.stringify({ streetAddress: "House 1, Road 2" }),
      subtotalMinor: 100_000,
      totalMinor: 106_000,
      createdAt,
      updatedAt: createdAt,
      ...values,
    })
    .run();
}

describe("W0.2 Orders list", () => {
  beforeAll(() => {
    process.env.DATABASE_PATH = testDbPath;
    process.env.AUTH_SECRET = "unit-test-only-auth-secret-32-chars-minimum-0001";
    process.env.APP_ENV = "test";
    closeDbForTests();
    seedDatabase({ ownerEmail: OWNER.email, ownerPassword: OWNER.password });
    registerUser({
      email: "buyer@drip4.test",
      password: "BuyerPass!2026",
      fullName: "Karim Mia",
      role: "customer",
    });
  });

  beforeEach(() => signInAs(OWNER.email));

  afterAll(() => {
    closeDbForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${testDbPath}${suffix}`, { force: true });
    }
  });

  describe("what the list shows", () => {
    beforeEach(() => {
      getDb().delete(orders).run();
    });

    it("gives 50 at a time, newest first, and each order once, also when many have the same time", async () => {
      for (let n = 100; n < 220; n += 1) {
        addOrder(`D4-${n}`, { createdAt: `2026-12-${10 + (n % 3)}T06:00:00.000Z` });
      }
      const seen: string[] = [];
      const pages: number[] = [];
      let before = "";
      for (let hasMore = true; hasMore; ) {
        const answer = await list(before ? { before } : {});
        pages.push(answer.orders.length);
        seen.push(...numbers(answer));
        before = answer.orders.at(-1)!.id;
        hasMore = answer.hasMore;
        if (pages.length > 9) throw new Error("The list never ends.");
      }

      const newestFirst = getDb()
        .select()
        .from(orders)
        .all()
        .sort((a, b) => (`${a.createdAt}${a.id}` < `${b.createdAt}${b.id}` ? 1 : -1))
        .map((order) => order.orderNumber);
      expect(pages).toEqual([50, 50, 20]);
      expect(seen).toEqual(newestFirst);
    });

    it("says that there is no more when the last page is full", async () => {
      for (let n = 100; n < 150; n += 1) addOrder(`D4-${n}`);
      const answer = await list();
      expect(answer).toMatchObject({ status: 200, hasMore: false });
      expect(answer.orders).toHaveLength(50);
    });

    it("gives short rows: what the table shows, without address, email or secrets", async () => {
      addOrder("D4-1", { codOtpHash: "secret", accessKeyHash: "secret" });
      const item = {
        orderId: "id-D4-1",
        productNameSnapshot: "Chocolate Hoodie",
        skuSnapshot: "HOOD-M",
        sizeSnapshot: "M",
        unitPriceMinor: 50_000,
        lineTotalMinor: 50_000,
      };
      getDb()
        .insert(orderItems)
        .values([
          { ...item, id: "a", quantity: 2 },
          { ...item, id: "b", quantity: 3 },
        ])
        .run();
      addOrder("D4-0", { createdAt: "2026-12-01T06:00:00.000Z" });

      const answer = await list();
      expect(answer.orders.map((order) => order.itemCount)).toEqual([5, 0]);
      expect(Object.keys(answer.orders[0]!).sort()).toEqual([
        "createdAt",
        "customerName",
        "customerPhone",
        "fulfillmentStatus",
        "id",
        "itemCount",
        "orderNumber",
        "paymentMethodName",
        "paymentReference",
        "paymentStatus",
        "status",
        "totalMinor",
      ]);
    });

    it("searches in number, name, email, phone and payment reference", async () => {
      addOrder("D4-AB12", { customerName: "Rahim Uddin", customerEmail: "Rahim@mail.test" });
      addOrder("D4-CD34", { customerPhone: "01899999999", paymentReference: "TRX_9X%" });
      addOrder("D4-EF56", { customerName: "রহিম উদ্দিন" });

      for (const q of ["ab12", "RAHIM U", "rahim@MAIL"]) {
        expect(numbers(await list({ q })), q).toEqual(["D4-AB12"]);
      }
      for (const q of ["9999", "trx_9x", "X%", " cd34 "]) {
        expect(numbers(await list({ q })), q).toEqual(["D4-CD34"]);
      }
      expect(numbers(await list({ q: "রহিম" }))).toEqual(["D4-EF56"]);
      // Signs that mean "anything" in a database are normal letters here.
      expect(numbers(await list({ q: "D4_AB12" }))).toEqual([]);
    });

    it("keeps status, work list, search and pages apart", async () => {
      const bkash = { paymentMethodCode: "bkash", paymentStatus: "pending_verification" } as const;
      addOrder("D4-CHECK", bkash);
      addOrder("D4-CHECK-CANCELLED", { ...bkash, status: "cancelled" });
      addOrder("D4-CHECK-REFUNDED", { ...bkash, status: "refunded" });
      addOrder("D4-COD", { status: "on_hold" });
      addOrder("D4-HOLD-BKASH", { status: "on_hold", paymentMethodCode: "bkash" });
      addOrder("D4-REFUND", { status: "cancelled", needsRefundReview: true });

      expect(numbers(await list({ queue: "payments_to_check" }))).toEqual(["D4-CHECK"]);
      expect(numbers(await list({ queue: "cod_waiting" }))).toEqual(["D4-COD"]);
      expect(numbers(await list({ queue: "refund_needed" }))).toEqual(["D4-REFUND"]);
      expect(numbers(await list({ status: "on_hold" })).sort()).toEqual(["D4-COD", "D4-HOLD-BKASH"]);
      expect(numbers(await list({ status: "on_hold", queue: "cod_waiting", q: "bkash" }))).toEqual([]);
      expect(numbers(await list({ status: "cancelled", q: "check" }))).toEqual(["D4-CHECK-CANCELLED"]);
      expect(numbers(await list({ status: "on_hold", before: "id-D4-HOLD-BKASH" }))).toEqual(["D4-COD"]);
    });

    it("shows orders to staff only", async () => {
      addOrder("D4-1");
      jar.clear();
      expect((await list()).status).toBe(401);
      signInAs("buyer@drip4.test");
      const answer = await list();
      expect(answer.status).toBe(403);
      expect(answer.orders).toBeUndefined();
    });
  });

  describe("with 45,000 orders, about one year", () => {
    beforeAll(() => {
      getDb().delete(orders).run();
      getSqlite().exec(`
        with recursive n(i) as (select 1 union all select i + 1 from n where i < 45000)
        insert into orders (
          id, order_number, customer_email, customer_name, customer_phone, status, payment_status,
          payment_method_code, payment_method_name, payment_reference, needs_refund_review,
          shipping_method_name, shipping_address_json, subtotal_minor, total_minor, created_at, updated_at
        )
        select
          printf('id-%05d', i), printf('D4-%06d', i), 'buyer' || i || '@mail.test', 'Buyer ' || i,
          printf('017%08d', i % 30000),
          case when i % 2250 = 0 then 'on_hold' when i % 9000 = 1 then 'cancelled'
            when i % 3000 = 2 then 'processing' else 'completed' end,
          case when i % 3000 = 2 then 'pending_verification' else 'paid' end,
          case when i % 3000 = 2 then 'bkash' else 'cod' end,
          case when i % 3000 = 2 then 'bKash' else 'Cash on delivery' end,
          case when i % 3000 = 2 then 'TRX' || i end,
          i % 9000 = 1,
          'Inside Dhaka',
          json_object('recipientName', 'Buyer ' || i, 'phone', printf('017%08d', i % 30000),
            'division', 'Dhaka', 'district', 'Dhaka', 'area', 'Dhanmondi',
            'streetAddress', 'House ' || i || ', Road 2, next to the blue mosque'),
          100000, 106000,
          strftime('%Y-%m-%dT%H:%M:%fZ', '2026-01-01', '+' || (i * 700) || ' seconds'),
          strftime('%Y-%m-%dT%H:%M:%fZ', '2026-01-01', '+' || (i * 700) || ' seconds')
        from n;
        insert into order_items (
          id, order_id, product_name_snapshot, sku_snapshot, size_snapshot,
          unit_price_minor, quantity, line_total_minor
        )
        select orders.id || '-' || pieces.column1, orders.id, 'Chocolate Hoodie', 'HOOD-M', 'M',
          50000, pieces.column1, 50000 * pieces.column1
        from orders cross join (values (1), (2)) as pieces;
      `);
    });

    it.each([
      { view: "all orders", query: {}, first: "D4-045000", rows: 50 },
      { view: "one status", query: { status: "completed" }, first: "D4-044999", rows: 50 },
      { view: "a status that few have", query: { status: "on_hold" }, first: "D4-045000", rows: 20 },
      { view: "payments to check", query: { queue: "payments_to_check" }, first: "D4-042002", rows: 15 },
      { view: "COD to confirm", query: { queue: "cod_waiting" }, first: "D4-045000", rows: 20 },
      { view: "refund needed", query: { queue: "refund_needed" }, first: "D4-036001", rows: 5 },
      { view: "one phone number", query: { q: "01700000007" }, first: "D4-030007", rows: 2 },
      { view: "a name that all have", query: { q: "buyer" }, first: "D4-045000", rows: 50 },
      { view: "a search without a result", query: { q: "nobody" }, first: undefined, rows: 0 },
      { view: "older than half a year", query: { before: "id-22500" }, first: "D4-022499", rows: 50 },
    ])("shows $view in under 300 ms and 60 KB", async ({ query, first, rows }) => {
      const answer = await list(query as Record<string, string>);

      expect(numbers(answer)[0]).toBe(first);
      expect(answer.orders).toHaveLength(rows);
      expect(answer.orders.every((order) => order.itemCount === 3)).toBe(true);
      expect(answer.bytes).toBeLessThan(60_000);
      expect(answer.milliseconds).toBeLessThan(300);
    });
  });
});
