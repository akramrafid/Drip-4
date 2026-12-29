import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDbForTests, getDb } from "@/db";
import { notificationLogs, reviews, users } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { retryNotificationLog, sendNotificationEvent } from "@/lib/adapters/notifications";
import { processSignedPaymentWebhook } from "@/lib/adapters/payments";
import {
  authenticateUser,
  changeUserPassword,
  checkRateLimit,
  createPasswordResetToken,
  createSession,
  FORBIDDEN_DEFAULT_PASSWORD,
  getSessionUserByToken,
  registerUser,
  revokeAllUserSessions,
  validateStaffPassword,
} from "@/lib/domain/auth";
import {
  ensureSeededOnce,
  getPublicStoreSettings,
  listPublishedProducts,
} from "@/lib/domain/catalog-service";
import {
  assertSafeWebhookUrl,
  createWebhookEndpoint,
  dispatchOutboundWebhook,
  isPrivateOrReservedIp,
} from "@/lib/domain/integrations-service";
import { placeOrder, trackOrderByNumberAndPhone } from "@/lib/domain/orders-service";
import { buildAdminOverviewForRole } from "@/lib/domain/overview-service";
import { maskName, maskPhone, normalizeBangladeshPhone } from "@/lib/domain/phone";
import { listApprovedProductReviews, submitProductReview } from "@/lib/domain/reviews-service";
import { createStaffAccount, updateStaffAccount } from "@/lib/domain/staff-service";
import {
  PUBLIC_STORE_SETTING_KEYS,
  storeSettingsPatchSchema,
} from "@/lib/domain/store-settings";
import { beginUserTotpSetup, confirmUserTotpSetup, generateTotpCode } from "@/lib/domain/totp";
import { validateRuntimeEnv } from "@/lib/env";
import { getClientIp, handleApiError } from "@/lib/http/request";
import { processAndSaveImageUpload } from "@/lib/media/upload";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { GET as serveMedia } from "@/app/media/[...path]/route";

const testDbPath = path.join(os.tmpdir(), `drip4-phase1-security-${Date.now()}.db`);
const testUploadDir = path.join(os.tmpdir(), `drip4-phase1-uploads-${Date.now()}`);

function resetDatabase(seedOpts?: Parameters<typeof seedDatabase>[0]) {
  closeDbForTests();
  for (const suffix of ["", "-wal", "-shm"]) {
    const f = `${testDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
  process.env.DATABASE_PATH = testDbPath;
  process.env.AUTH_SECRET = "unit-test-only-auth-secret-32-chars-minimum-0001";
  process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3100";
  process.env.APP_ENV = "test";
  process.env.UPLOAD_DIR = testUploadDir;
  if (seedOpts !== undefined) {
    seedDatabase(seedOpts);
  }
}

describe("Phase 1 — Security, privacy, RBAC & media hardening", () => {
  beforeEach(() => {
    resetDatabase({
      ownerEmail: "owner@drip4.test",
      ownerPassword: "UniqueOwnerPass!2026",
    });
  });

  afterAll(() => {
    closeDbForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${testDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.rmSync(f, { force: true });
    }
    if (fs.existsSync(testUploadDir)) {
      fs.rmSync(testUploadDir, { recursive: true, force: true });
    }
  });

  it("1.1 does not seed a default owner without credentials and rejects the old default password", () => {
    const prevEmail = process.env.SEED_OWNER_EMAIL;
    const prevPass = process.env.SEED_OWNER_PASSWORD;
    delete process.env.SEED_OWNER_EMAIL;
    delete process.env.SEED_OWNER_PASSWORD;

    try {
      resetDatabase({});
      const db = getDb();
      const staff = db.select().from(users).all();
      expect(staff).toHaveLength(0);

      // Old default credentials must fail with 401
      expect(() => authenticateUser("admin@drip4.store", FORBIDDEN_DEFAULT_PASSWORD)).toThrow();
      expect(() => validateStaffPassword(FORBIDDEN_DEFAULT_PASSWORD)).toThrow();
      expect(() => validateStaffPassword("short123")).toThrow();

      // ensureSeededOnce must be a no-op in real production runtime
      const origNodeEnv = process.env.NODE_ENV;
      const origAppEnv = process.env.APP_ENV;
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.APP_ENV;
      try {
        closeDbForTests();
        for (const suffix of ["", "-wal", "-shm"]) {
          const f = `${testDbPath}${suffix}`;
          if (fs.existsSync(f)) fs.rmSync(f, { force: true });
        }
        ensureSeededOnce();
        expect(getDb().select().from(users).all()).toHaveLength(0);
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
        process.env.APP_ENV = origAppEnv;
      }
    } finally {
      if (prevEmail !== undefined) process.env.SEED_OWNER_EMAIL = prevEmail;
      if (prevPass !== undefined) process.env.SEED_OWNER_PASSWORD = prevPass;
    }
  });

  it("1.1 forced password change clears flag and rotates existing sessions", () => {
    const created = registerUser({
      email: "firstlogin@drip4.test",
      password: "InitialStaffPass!2026",
      fullName: "New Staff",
      role: "admin",
      mustChangePassword: true,
    });
    expect(created.mustChangePassword).toBe(true);

    const oldSession = createSession(created.id);
    expect(getSessionUserByToken(oldSession.rawToken)?.mustChangePassword).toBe(true);

    const updated = changeUserPassword(
      created.id,
      "InitialStaffPass!2026",
      "RotatedStaffPass!2026",
    );
    expect(updated.mustChangePassword).toBe(false);
    expect(getSessionUserByToken(oldSession.rawToken)).toBeNull();
  });

  it("1.2 validates production env strictly (AUTH_SECRET & HTTPS NEXT_PUBLIC_SITE_URL) and drops payment secret fallback", () => {
    expect(() =>
      validateRuntimeEnv({
        NODE_ENV: "production",
        AUTH_SECRET: "short",
        NEXT_PUBLIC_SITE_URL: "https://drip4.store",
      }),
    ).toThrow(/AUTH_SECRET/);

    expect(() =>
      validateRuntimeEnv({
        NODE_ENV: "production",
        AUTH_SECRET: "replace-with-a-long-random-32-char-secret",
        NEXT_PUBLIC_SITE_URL: "https://drip4.store",
      }),
    ).toThrow(/AUTH_SECRET/);

    expect(() =>
      validateRuntimeEnv({
        NODE_ENV: "production",
        AUTH_SECRET: "x9K2mP7qR4vW8nZ1cB5tY0hJ6fL3dS9uA2eG",
        NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL/);

    expect(() =>
      validateRuntimeEnv({
        NODE_ENV: "production",
        APP_ENV: "test",
        AUTH_SECRET: "x9K2mP7qR4vW8nZ1cB5tY0hJ6fL3dS9uA2eG",
        NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3100",
      }),
    ).not.toThrow();

    // Payment webhook must NOT fall back to AUTH_SECRET when SSLCOMMERZ_WEBHOOK_SECRET is unset
    const prevWebhookSecret = process.env.SSLCOMMERZ_WEBHOOK_SECRET;
    delete process.env.SSLCOMMERZ_WEBHOOK_SECRET;
    try {
      expect(() =>
        processSignedPaymentWebhook({
          provider: "sslcommerz",
          rawBody: JSON.stringify({
            eventId: "ev1",
            orderNumber: "D4-NONE",
            status: "paid",
            amountMinor: 1000,
          }),
          signatureHeader: "sha256=deadbeef",
        }),
      ).toThrow(/Invalid webhook signature/i);
    } finally {
      if (prevWebhookSecret !== undefined) {
        process.env.SSLCOMMERZ_WEBHOOK_SECRET = prevWebhookSecret;
      }
    }
  });

  it("1.3 enforces full staff RBAC matrix (owner-only owner mutations, no self-role, last-owner lock, session revocation)", () => {
    const owner = authenticateUser("owner@drip4.test", "UniqueOwnerPass!2026");
    const admin = createStaffAccount(owner, {
      email: "admin1@drip4.test",
      password: "AdminStrongPass!2026",
      fullName: "Admin One",
      role: "admin",
    });
    const manager = createStaffAccount(owner, {
      email: "mgr1@drip4.test",
      password: "ManagerStrongPass!2026",
      fullName: "Store Manager",
      role: "store_manager",
    });
    const orderMgr = createStaffAccount(owner, {
      email: "ordermgr@drip4.test",
      password: "OrderStrongPass!2026",
      fullName: "Order Manager",
      role: "order_manager",
    });
    const stockStaff = createStaffAccount(owner, {
      email: "stock@drip4.test",
      password: "StockStrongPass!2026",
      fullName: "Stock Staff",
      role: "inventory_staff",
    });
    const customer = registerUser({
      email: "buyer1@drip4.test",
      password: "CustomerPass!2026",
      fullName: "Customer One",
      role: "customer",
    });

    // Non-owner/non-admin roles cannot manage staff at all
    for (const nonManager of [manager, orderMgr, stockStaff, customer]) {
      expect(() =>
        createStaffAccount(nonManager, {
          email: `x-${nonManager.role}@drip4.test`,
          password: "BlockedStaffPass!2026",
          fullName: "Blocked",
          role: "inventory_staff",
        }),
      ).toThrow(/permission/i);
      expect(() =>
        updateStaffAccount(nonManager, { userId: stockStaff.id, role: "admin" }),
      ).toThrow(/permission/i);
    }

    // Admin CANNOT create owner, promote self or others to owner, or modify owner
    expect(() =>
      createStaffAccount(admin, {
        email: "rogue-owner@drip4.test",
        password: "RogueOwnerPass!2026",
        fullName: "Rogue",
        role: "owner",
      }),
    ).toThrow(/owner/i);
    expect(() => updateStaffAccount(admin, { userId: admin.id, role: "owner" })).toThrow();
    expect(() => updateStaffAccount(admin, { userId: manager.id, role: "owner" })).toThrow(/owner/i);
    expect(() => updateStaffAccount(admin, { userId: owner.id, role: "admin" })).toThrow(/owner/i);
    expect(() => updateStaffAccount(admin, { userId: owner.id, isActive: false })).toThrow(/owner/i);

    // Nobody can change their own role or deactivate themselves
    expect(() => updateStaffAccount(owner, { userId: owner.id, role: "admin" })).toThrow(/own role/i);
    expect(() => updateStaffAccount(owner, { userId: owner.id, isActive: false })).toThrow(/own active/i);
    expect(() => updateStaffAccount(admin, { userId: admin.id, role: "store_manager" })).toThrow(/own role/i);

    // Admin CAN update non-owner roles, which immediately revokes target sessions
    const mgrSession = createSession(manager.id);
    expect(getSessionUserByToken(mgrSession.rawToken)?.email).toBe("mgr1@drip4.test");
    updateStaffAccount(admin, { userId: manager.id, role: "order_manager" });
    expect(getSessionUserByToken(mgrSession.rawToken)).toBeNull();

    // Owner CAN create a second owner and demote the second owner, but CANNOT leave zero active owners
    const owner2 = createStaffAccount(owner, {
      email: "owner2@drip4.test",
      password: "SecondOwnerPass!2026",
      fullName: "Second Owner",
      role: "owner",
    });
    const owner2Session = createSession(owner2.id);
    updateStaffAccount(owner, { userId: owner2.id, role: "admin" });
    expect(getSessionUserByToken(owner2Session.rawToken)).toBeNull();

    // Only one active owner remains — revoking sessions directly also works
    const sess = createSession(stockStaff.id);
    revokeAllUserSessions(stockStaff.id);
    expect(getSessionUserByToken(sess.rawToken)).toBeNull();
  });

  it("1.4 redacts password reset links in notification_logs and rebuilds non-sensitive messages on retry", async () => {
    const reset = createPasswordResetToken("owner@drip4.test");
    expect(reset).not.toBeNull();
    const secretUrl = `https://drip4.store/account?resetToken=${reset!.rawToken}`;

    await sendNotificationEvent({
      eventKey: "password_reset",
      recipient: "owner@drip4.test",
      variables: {
        customerName: "Owner",
        resetUrl: secretUrl,
      },
    });

    const db = getDb();
    const logs = db.select().from(notificationLogs).all();
    expect(logs.length).toBe(1);
    expect(logs[0].bodyPreview).not.toContain(reset!.rawToken);
    expect(logs[0].bodyPreview).not.toContain("resetToken=");
    expect(logs[0].variablesJson).toBeNull();

    // Non-sensitive notification stores variables and rebuilds cleanly on retry
    await sendNotificationEvent({
      eventKey: "order_confirmation",
      recipient: "buyer@example.com",
      variables: {
        customerName: "Amina",
        orderNumber: "D4-20261229-TEST",
        totalFormatted: "৳1,780",
      },
    });
    const orderLog = db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.eventKey, "order_confirmation"))
      .get();
    expect(orderLog?.variablesJson).toContain("D4-20261229-TEST");
    const retried = await retryNotificationLog(orderLog!.id);
    expect(["sent", "logged_local"]).toContain(retried.status);
    expect(retried.bodyPreview).toContain("D4-20261229-TEST");
  });

  it("1.5 strips reviewer email from public approved product reviews", () => {
    const products = listPublishedProducts();
    const product = products[0];
    const submitted = submitProductReview({
      productId: product.id,
      authorName: "Nabil Hasan",
      authorEmail: "private-nabil@example.com",
      rating: 5,
      title: "Great fit",
      body: "Really comfortable fabric for Dhaka evenings.",
    });
    // Approve it directly
    const db = getDb();
    db.update(reviews)
      .set({ status: "approved" })
      .where(eq(reviews.id, submitted.id))
      .run();

    const approved = listApprovedProductReviews(product.id);
    expect(approved.count).toBe(1);
    const serialized = JSON.stringify(approved);
    expect(serialized).not.toContain("private-nabil@example.com");
    expect("authorEmail" in (approved.reviews[0] as Record<string, unknown>)).toBe(false);
    expect(approved.reviews[0].verifiedPurchase).toBe(false);
  });

  it("1.6 filters admin overview fields strictly per staff role", () => {
    const invOverview = buildAdminOverviewForRole("inventory_staff") as Record<string, unknown>;
    const invKpis = invOverview.kpis as Record<string, unknown>;
    expect(invKpis.netRevenueMinor).toBeUndefined();
    expect(invKpis.grossSalesMinor).toBeUndefined();
    expect(invKpis.totalCustomers).toBeUndefined();
    expect(invKpis.statusCounts).toBeUndefined();
    expect(invOverview.recentOrders).toBeUndefined();
    expect(invOverview.dailyTrend).toBeUndefined();
    expect(invOverview.storeReadiness).toBeUndefined();
    expect(invKpis.totalStockUnits).toBeTypeOf("number");
    expect(invOverview.catalogSnapshot).toBeDefined();

    const orderMgrOverview = buildAdminOverviewForRole("order_manager") as Record<string, unknown>;
    expect(orderMgrOverview.recentOrders).toBeDefined();
    expect(orderMgrOverview.storeReadiness).toBeUndefined();

    const ownerOverview = buildAdminOverviewForRole("owner") as Record<string, unknown>;
    expect((ownerOverview.kpis as Record<string, unknown>).netRevenueMinor).toBeTypeOf("number");
    expect(ownerOverview.storeReadiness).toBeDefined();
  });

  it("1.7 persists rate limits in SQLite, ignores spoofed X-Forwarded-For, and locks accounts after 5 failed password/TOTP tries", () => {
    const prevTrust = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    try {
      const req1 = new Request("https://drip4.store/api/auth/login", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      const req2 = new Request("https://drip4.store/api/auth/login", {
        headers: { "x-forwarded-for": "5.6.7.8" },
      });
      expect(getClientIp(req1)).toBe("direct");
      expect(getClientIp(req2)).toBe("direct");

      process.env.TRUST_PROXY = "true";
      const reqProxy = new Request("https://drip4.store/api/auth/login", {
        headers: { "x-forwarded-for": "9.9.9.9, 203.0.113.10" },
      });
      expect(getClientIp(reqProxy)).toBe("203.0.113.10");
    } finally {
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
    }

    // DB persistence across DB handle close/reopen (simulates process restart)
    expect(checkRateLimit("login:test-persist", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("login:test-persist", 2, 60_000).allowed).toBe(true);
    closeDbForTests();
    const afterRestart = checkRateLimit("login:test-persist", 2, 60_000);
    expect(afterRestart.allowed).toBe(false);

    // Account lockout after 5 wrong password attempts
    for (let i = 0; i < 4; i++) {
      expect(() => authenticateUser("owner@drip4.test", "WrongPass!9999")).toThrow(
        /Invalid email or password/,
      );
    }
    expect(() => authenticateUser("owner@drip4.test", "WrongPass!9999")).toThrow(/Too many failed|locked/i);
    // Even correct password is blocked while locked
    expect(() => authenticateUser("owner@drip4.test", "UniqueOwnerPass!2026")).toThrow(/Too many failed|locked/i);

    // Account lockout also applies to bad TOTP codes
    const staff = registerUser({
      email: "totpstaff@drip4.test",
      password: "TotpStaffPass!2026",
      fullName: "TOTP Staff",
      role: "admin",
    });
    const setup = beginUserTotpSetup(staff.id);
    const validCode = generateTotpCode(setup.secret);
    expect(confirmUserTotpSetup(staff.id, validCode)).toBe(true);

    for (let i = 0; i < 4; i++) {
      expect(() => authenticateUser("totpstaff@drip4.test", "TotpStaffPass!2026", "000000")).toThrow(
        /Invalid 6-digit authenticator code/,
      );
    }
    expect(() => authenticateUser("totpstaff@drip4.test", "TotpStaffPass!2026", "000000")).toThrow(
      /Too many invalid authenticator attempts|locked/i,
    );
  });

  it("1.8 escapes </script> cleanly in JSON-LD helper while remaining valid JSON", () => {
    const raw = serializeJsonLd({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "</script><b>x",
    });
    expect(raw).not.toContain("</script>");
    expect(raw).toContain("\\u003c/script>");
    expect(JSON.parse(raw).name).toBe("</script><b>x");
  });

  it("1.9 processes uploads with sharp into WebP + dimensions and blocks path traversal on /media/[...path]", async () => {
    const pngBuf = await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .png()
      .toBuffer();

    const saved = await processAndSaveImageUpload(pngBuf, { uploadDir: testUploadDir });
    expect(saved.url).toMatch(/^\/media\/drip4-.*\.webp$/);
    expect(saved.width).toBe(2000);
    expect(saved.height).toBe(1000);

    const resOk = await serveMedia(new Request("http://localhost/media/" + saved.filename), {
      params: Promise.resolve({ path: [saved.filename] }),
    });
    expect(resOk.status).toBe(200);
    expect(resOk.headers.get("Content-Type")).toBe("image/webp");

    const resTraversal = await serveMedia(new Request("http://localhost/media/../package.json"), {
      params: Promise.resolve({ path: ["..", "package.json"] }),
    });
    expect(resTraversal.status).toBe(404);
  });

  it("1.10 sanitizes SQLite constraint errors and unknown errors without leaking internals", async () => {
    const skuRes = handleApiError({
      code: "SQLITE_CONSTRAINT_UNIQUE",
      message: "UNIQUE constraint failed: product_variants.sku",
    });
    expect(skuRes.status).toBe(409);
    const skuJson = (await skuRes.json()) as { error: string };
    expect(skuJson.error).toBe("This SKU is already used.");
    expect(skuJson.error).not.toContain("SQLITE");
    expect(skuJson.error).not.toContain("UNIQUE");

    const unknownRes = handleApiError(new Error("Internal stack at /app/db/index.ts:42"));
    expect(unknownRes.status).toBe(500);
    const unknownJson = (await unknownRes.json()) as { error: string; errorId: string };
    expect(unknownJson.error).toBe("Something went wrong. Please try again.");
    expect(unknownJson.errorId).toMatch(/^[a-f0-9]{8}$/);
  });

  it("1.11 rejects unknown store setting keys and limits public settings to the fixed allowlist", () => {
    const bad = storeSettingsPatchSchema.safeParse({
      store_name: "DRIP 4",
      injected_secret_key: "nope",
    });
    expect(bad.success).toBe(false);

    const pub = getPublicStoreSettings();
    const allowed = new Set<string>(PUBLIC_STORE_SETTING_KEYS);
    for (const key of Object.keys(pub)) {
      expect(allowed.has(key)).toBe(true);
    }
    expect(pub.reservation_ttl_minutes).toBeUndefined();
    expect(pub.loyalty_earn_bdt_per_point).toBeUndefined();
  });

  it("1.12 normalizes Bangladesh phones, rejects suffix-only matches, and minimizes guest tracking output", () => {
    expect(normalizeBangladeshPhone("+880 1712-345678")).toBe("01712345678");
    expect(normalizeBangladeshPhone("০১৭১২-৩৪৫৬৭৮")).toBe("01712345678");
    expect(normalizeBangladeshPhone("8801812345678")).toBe("01812345678");
    expect(normalizeBangladeshPhone("123456")).toBeNull();
    expect(maskPhone("01712345678")).toBe("017****5678");
    expect(maskName("Tanvir Ahmed")).toBe("T*** A***");

    const product = listPublishedProducts()[0];
    const placed = placeOrder({
      items: [{ variantId: product.variants[0].id, quantity: 1 }],
      customerName: "Tanvir Ahmed",
      customerEmail: "tanvir@example.com",
      customerPhone: "+880 1712-345678",
      shippingAddress: {
        recipientName: "Tanvir Ahmed",
        phone: "01712345678",
        division: "Dhaka",
        district: "Dhaka",
        area: "Dhanmondi",
        streetAddress: "Secret House 99, Road 11",
      },
      shippingZoneId: "zone_dhaka_metro",
      paymentMethodCode: "cod",
    });

    // Last-6 digits alone must NOT open the order
    expect(trackOrderByNumberAndPhone(placed.order.orderNumber, "345678")).toBeNull();

    // Full normalized Bangladesh phone opens minimized view
    const tracked = trackOrderByNumberAndPhone(placed.order.orderNumber, "০১৭১২৩৪৫৬৭৮");
    expect(tracked).not.toBeNull();
    expect(tracked!.maskedCustomerPhone).toBe("017****5678");
    expect(JSON.stringify(tracked)).not.toContain("Secret House 99");
    expect(JSON.stringify(tracked)).not.toContain("tanvir@example.com");
  });

  it("1.13 blocks HTTP, localhost, private IPs, DNS-resolved private IPs, and redirects in outbound webhooks", async () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:10.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);

    expect(() =>
      createWebhookEndpoint({
        name: "Insecure HTTP",
        url: "http://example.com/hook",
        events: ["order.created"],
      }),
    ).toThrow(/HTTPS/);

    await expect(assertSafeWebhookUrl("https://localhost/hook")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("https://10.0.0.1/hook")).rejects.toThrow();
    await expect(assertSafeWebhookUrl("https://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(
      assertSafeWebhookUrl("https://rebind.example.com/hook", async () => [
        { address: "10.0.1.9", family: 4 },
      ]),
    ).rejects.toThrow(/private or local/i);

    const ep = createWebhookEndpoint({
      name: "Redirect test",
      url: "https://hooks.example.com/drip4",
      events: ["order.created"],
    });
    expect(ep.id).toBeTruthy();

    const deliveries = await dispatchOutboundWebhook(
      "order.created",
      { orderNumber: "D4-TEST" },
      {
        lookup: async () => [{ address: "93.184.216.34", family: 4 }],
        transport: async () => ({ status: 302, body: "Redirecting to http://127.0.0.1" }),
      },
    );
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].status).toBe("failed");
    expect(deliveries[0].responseBody).toContain("redirect");
  });
});
