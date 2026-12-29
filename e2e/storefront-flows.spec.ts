import { expect, test } from "@playwright/test";

const E2E_OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "admin@drip4.store";
const E2E_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "E2eTestOwner!2026";

// Minimal 1x1 valid PNG buffer for live upload verification
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe.serial("Core storefront, admin, guest tracking & Bangladesh checkout flows", () => {
  let placedOrderNumber = "";
  let privateOrderUrl = "";
  const customerPhone = "01712345678";

  test("1. Home -> product -> bag -> no-email COD checkout -> private confirmation page (reload + 404 wrong key)", async ({
    page,
  }, testInfo) => {
    const googleFontRequests: string[] = [];
    const cspViolations: string[] = [];

    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("fonts.googleapis.com") || url.includes("fonts.gstatic.com")) {
        googleFontRequests.push(url);
      }
    });

    await page.addInitScript(() => {
      window.addEventListener("securitypolicyviolation", (event) => {
        (window as unknown as { __cspViolations?: string[] }).__cspViolations =
          (window as unknown as { __cspViolations?: string[] }).__cspViolations || [];
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${event.violatedDirective}: ${event.blockedURI}`,
        );
      });
    });

    const homeRes = await page.goto("/");
    expect(homeRes).not.toBeNull();
    const headers = homeRes!.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy-report-only"]).toContain("default-src 'self'");

    await expect(page.getByRole("button", { name: "Shop the edit" })).toBeVisible();

    // Open the first piece on the rail and navigate to its full product page
    await page.getByRole("button", { name: "Shop the edit" }).click();
    const fullProductLink = page.getByRole("link", { name: /Open full product page/i });
    await expect(fullProductLink).toBeVisible();
    await fullProductLink.click();

    await page.waitForURL(/\/products\/.+/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const pageViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    cspViolations.push(...pageViolations);

    // Choose size M and add to bag
    await page.getByRole("button", { name: "M", exact: true }).click();
    await page.getByRole("button", { name: /Add to Bag/i }).click();
    await expect(page.getByRole("button", { name: /Added to Bag/i })).toBeVisible();

    // Open shopping bag drawer and proceed to checkout
    await page.getByRole("button", { name: "Open Bag" }).click();
    const checkoutLink = page.getByRole("link", { name: /Proceed to Checkout/i });
    await expect(checkoutLink).toBeVisible();
    await checkoutLink.click();

    await page.waitForURL(/\/checkout/);
    await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();

    // Task 3.4: No setup placeholder text may ever appear to shoppers
    await expect(page.locator("body")).not.toContainText(/Configure your|Admin ->/i);

    // Task 3.3: Place COD order WITHOUT email
    await page.getByLabel("Full name").fill(`E2E Buyer ${testInfo.project.name}`);
    await page.getByLabel("Phone number (Bangladesh)").fill(customerPhone);
    await page.getByLabel("Area / Thana", { exact: true }).selectOption("Dhanmondi");
    await page.getByLabel("House, Road, Flat / Street address").fill("House 12, Road 9/A");

    await page.getByRole("radio", { name: /Cash on Delivery/i }).check();
    await page.getByRole("button", { name: /Place Order/i }).click();

    // Task 3.9: Navigates to real private confirmation URL `/orders/D4-...?key=...`
    await page.waitForURL(/\/orders\/D4-[A-Z0-9-]+.*\?key=[a-f0-9]+/);
    privateOrderUrl = page.url();
    await expect(page.getByText("Order saved")).toBeVisible();
    const receiptHeading = await page.getByRole("heading", { level: 1 }).textContent();
    placedOrderNumber = (receiptHeading ?? "").trim();
    expect(placedOrderNumber).toMatch(/^D4-\d{8}-[A-Z0-9]+$/);

    // Reloading private confirmation URL keeps the receipt visible (not "Your bag is empty")
    const reloadRes = await page.reload();
    expect(reloadRes?.status()).toBe(200);
    expect(reloadRes?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(reloadRes?.headers()["cache-control"]).toContain("no-store");
    await expect(page.getByRole("heading", { level: 1, name: placedOrderNumber })).toBeVisible();

    // Wrong key returns true HTTP 404
    const badKeyRes = await page.request.get(
      `/orders/${encodeURIComponent(placedOrderNumber)}?key=deadbeefdeadbeefdeadbeef`,
    );
    expect(badKeyRes.status()).toBe(404);

    expect(googleFontRequests).toEqual([]);
    expect(cspViolations).toEqual([]);
  });

  test("2. Staff login -> upload -> manual bKash guard/approve/reject -> COD confirm & deliver", async ({
    page,
    request,
  }) => {
    expect(placedOrderNumber).toMatch(/^D4-/);

    const adminPageRes = await page.goto("/admin");
    expect(adminPageRes?.headers()["cache-control"]).toContain("no-store");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in to Store Admin" }),
    ).toBeVisible();

    const emailInput = page.getByLabel("Staff Email");
    await expect(emailInput).toHaveValue("");

    const oldLoginRes = await request.post("/api/auth/login", {
      data: { email: E2E_OWNER_EMAIL, password: "ChangeMe123!" },
    });
    expect(oldLoginRes.status()).toBe(401);

    await emailInput.fill(E2E_OWNER_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill(E2E_OWNER_PASSWORD);
    await page.getByRole("button", { name: "Enter Store Admin" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Store Overview" })).toBeVisible();

    // Test runtime image upload -> served at /media/... -> resizable via next/image -> traversal 404
    const uploadRes = await page.request.post("/api/admin/upload", {
      multipart: {
        file: {
          name: "sample.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        },
      },
    });
    expect(uploadRes.status()).toBe(201);
    const uploaded = (await uploadRes.json()) as {
      url: string;
      filename: string;
      width: number;
      height: number;
    };
    expect(uploaded.url).toMatch(/^\/media\/drip4-.*\.webp$/);

    const mediaRes = await page.request.get(uploaded.url);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()["content-type"]).toBe("image/webp");

    const nextImgRes = await page.request.get(
      `/_next/image?url=${encodeURIComponent(uploaded.url)}&w=384&q=75`,
    );
    expect(nextImgRes.status()).toBe(200);

    const traversalRes = await page.request.get("/media/..%2Fpackage.json");
    expect(traversalRes.status()).toBe(404);

    // Task 2.14 & Task 3.4: Settings zone preservation + refusal to enable unconfigured manual bKash
    const settingsBefore = await (await page.request.get("/api/admin/settings")).json();
    const dhakaBefore = settingsBefore.shippingZones.find(
      (z: { code: string }) => z.code === "dhaka_metro",
    );
    const bkashRow = settingsBefore.paymentMethods.find(
      (p: { code: string }) => p.code === "manual_bkash",
    );

    const badBkashRes = await page.request.patch("/api/admin/settings", {
      data: {
        paymentMethods: [
          {
            id: bkashRow.id,
            name: bkashRow.name,
            description: bkashRow.description,
            accountDetails: "Configure your bKash number",
            accountType: null,
            requiresReference: true,
            isEnabled: true,
            sandboxMode: false,
          },
        ],
      },
    });
    expect(badBkashRes.status()).toBe(400);

    const patchRes = await page.request.patch("/api/admin/settings", {
      data: {
        shippingZones: [
          {
            id: dhakaBefore.id,
            code: dhakaBefore.code,
            name: dhakaBefore.name,
            methodType: dhakaBefore.methodType,
            rateMinor: dhakaBefore.rateMinor,
            freeShippingThresholdMinor: dhakaBefore.freeShippingThresholdMinor,
            estimatedDays: dhakaBefore.estimatedDays,
            isActive: dhakaBefore.isActive,
          },
        ],
      },
    });
    expect(patchRes.status()).toBe(200);
    const settingsAfter = await (await page.request.get("/api/admin/settings")).json();
    const dhakaAfter = settingsAfter.shippingZones.find(
      (z: { code: string }) => z.code === "dhaka_metro",
    );
    expect(dhakaAfter.areas).toEqual(dhakaBefore.areas);
    expect(dhakaAfter.instructions).toEqual(dhakaBefore.instructions);

    // Navigate to Orders
    const mobileMenuBtn = page.getByRole("button", { name: "Open admin navigation" });
    if (await mobileMenuBtn.isVisible()) {
      await mobileMenuBtn.click();
      await page
        .getByRole("dialog", { name: "Admin navigation" })
        .getByRole("button", { name: /^Orders\b/ })
        .click();
    } else {
      await page.locator("aside").getByRole("button", { name: /^Orders\b/ }).click();
    }

    await expect(
      page.getByRole("heading", { level: 1, name: "Orders & Fulfillment" }),
    ).toBeVisible();

    const orderRow = page.getByRole("row", { name: new RegExp(placedOrderNumber) });
    await expect(orderRow).toBeVisible();
    await orderRow.click();

    await expect(page.getByRole("heading", { level: 2, name: placedOrderNumber })).toBeVisible();

    // Task 3.7: Confirm waiting COD order with 1 tap before packing
    await page.getByRole("button", { name: "Confirm COD" }).click();
    await expect(page.getByText("COD order confirmed and buyer notified.")).toBeVisible();

    // Advance cleanly through strict workflow: Packed -> Shipped -> Delivered -> Completed
    for (const step of [
      { status: "processing", fulfillment: "packing" },
      { status: "processing", fulfillment: "shipped" },
      { status: "processing", fulfillment: "delivered" },
      { status: "completed", fulfillment: "delivered" },
    ]) {
      await page.getByLabel("Order Status").selectOption(step.status);
      await page.getByLabel("Fulfillment").selectOption(step.fulfillment);
      await page.getByRole("button", { name: "Save order changes" }).click();
      await expect(page.getByText("Order updated and audit logged.")).toBeVisible();
    }
  });

  test("3. Guest opens private order link on another device -> requests exchange + checks minimized tracking", async ({
    browser,
  }, testInfo) => {
    expect(placedOrderNumber).toMatch(/^D4-/);
    expect(privateOrderUrl).toContain("/orders/");

    const isMobile = testInfo.project.name === "mobile";
    const guestContext = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
    });
    const guestPage = await guestContext.newPage();

    try {
      // Task 3.9: Private confirmation link opens on another browser/phone AND allows guest exchange!
      await guestPage.goto(privateOrderUrl);
      await expect(
        guestPage.getByRole("heading", { level: 1, name: placedOrderNumber }),
      ).toBeVisible();
      await expect(guestPage.getByText(/Need a size exchange or return/i)).toBeVisible();
      await guestPage.getByLabel("Replacement size").selectOption("L");
      await guestPage.getByLabel("Reason").fill("Need size L instead of M");
      await guestPage.getByRole("button", { name: "Request exchange" }).click();
      await expect(guestPage.getByText(/Your exchange request has been submitted/i)).toBeVisible();

      // Raw guest tracking API still omits private address & email
      const apiRes = await guestPage.request.post("/api/orders/track", {
        data: { orderNumber: placedOrderNumber, contact: customerPhone },
      });
      expect(apiRes.status()).toBe(200);
      const apiJson = await apiRes.json();
      expect(apiJson.order.shippingAddress).toBeUndefined();
      expect(apiJson.order.customerEmail).toBeUndefined();
      expect(apiJson.order.maskedCustomerPhone).toContain("****");

      await guestPage.goto("/orders/track");
      await expect(guestPage.getByRole("heading", { level: 1, name: "Track Order" })).toBeVisible();

      await guestPage.getByLabel("Order Number").fill(placedOrderNumber);
      await guestPage.getByLabel("Phone or Email").fill(customerPhone);
      await guestPage.getByRole("button", { name: "Look up order" }).click();

      await expect(
        guestPage.getByRole("heading", { level: 2, name: placedOrderNumber }),
      ).toBeVisible();
      await expect(guestPage.getByText("completed", { exact: true })).toBeVisible();
      await expect(guestPage.getByText("delivered", { exact: true })).toBeVisible();
    } finally {
      await guestContext.close();
    }
  });

  test("4. District/Area auto-pricing + Checkout quote live update from bag drawer (Tasks 2.5 & 3.2)", async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile";
    const ctx = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
    });
    const page = await ctx.newPage();

    try {
      await page.goto("/products/chocolate-hoodie");
      await page.getByRole("button", { name: "L", exact: true }).click();
      await page.getByRole("button", { name: /Add to Bag/i }).click();
      await expect(page.getByRole("button", { name: /Added to Bag/i })).toBeVisible();

      await page.goto("/checkout");
      await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();

      // Default Dhaka / Dhanmondi -> Inside Dhaka ৳80 -> ৳1,700 + ৳80 = ৳1,780
      await expect(page.getByRole("button", { name: /Place Order · ৳1,780/ })).toBeVisible();

      // Switch District to Chattogram -> server computes Outside Dhaka ৳150 -> ৳1,850
      await page.getByLabel("District", { exact: true }).selectOption({ label: "Chattogram (চট্টগ্রাম) — Chattogram" });
      await expect(page.getByRole("button", { name: /Place Order · ৳1,850/ })).toBeVisible();

      // Open Bag drawer and increment quantity to 2 hoodies -> ৳3,400 + ৳150 = ৳3,550
      await page.getByRole("button", { name: /Open shopping bag/i }).click();
      const bagDialog = page.getByRole("dialog", { name: /Shopping bag/i });
      await expect(bagDialog).toBeVisible();
      await bagDialog.getByRole("button", { name: /Increase quantity/i }).click();
      await expect(bagDialog.getByText("৳3,400").first()).toBeVisible();
      await bagDialog.getByRole("button", { name: /Close shopping bag/i }).click();

      // Submit button MUST reflect the fresh server total ৳3,550
      await expect(page.getByRole("button", { name: /Place Order · ৳3,550/ })).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test("5. Manual bKash checkout + Admin Payments to check Approve & Reject (Task 3.4)", async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile";
    const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const staffCtx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
    const staffPage = await staffCtx.newPage();

    try {
      // Sign in as owner and enable configured manual bKash
      await staffPage.goto("/admin");
      await staffPage.getByLabel("Staff Email").fill(E2E_OWNER_EMAIL);
      await staffPage.getByLabel("Password", { exact: true }).fill(E2E_OWNER_PASSWORD);
      await staffPage.getByRole("button", { name: "Enter Store Admin" }).click();
      await expect(staffPage.getByRole("heading", { level: 1, name: "Store Overview" })).toBeVisible();

      const settings = await (await staffPage.request.get("/api/admin/settings")).json();
      const bkash = settings.paymentMethods.find((p: { code: string }) => p.code === "manual_bkash");
      const enableRes = await staffPage.request.patch("/api/admin/settings", {
        data: {
          paymentMethods: [
            {
              id: bkash.id,
              name: bkash.name,
              description: bkash.description,
              accountDetails: "01711000111",
              accountType: "payment",
              instructions: "Use bKash Payment and enter TrxID.",
              requiresReference: true,
              isEnabled: true,
              sandboxMode: false,
            },
          ],
        },
      });
      expect(enableRes.status()).toBe(200);

      // Helper: place a manual bKash order from the storefront browser
      const placeManualBkashOrder = async (trxId: string, last4: string) => {
        const buyerCtx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
        const buyerPage = await buyerCtx.newPage();
        try {
          await buyerPage.goto("/products/chocolate-hoodie");
          await buyerPage.getByRole("button", { name: "M", exact: true }).click();
          await buyerPage.getByRole("button", { name: /Add to Bag/i }).click();
          await expect(buyerPage.getByRole("button", { name: /Added to Bag/i })).toBeVisible();

          await buyerPage.goto("/checkout");
          await buyerPage.getByLabel("Full name").fill(`bKash Buyer ${trxId}`);
          await buyerPage.getByLabel("Phone number (Bangladesh)").fill(`0171234${last4}`);
          await buyerPage.getByLabel("House, Road, Flat / Street address").fill("Road 9, Dhanmondi");
          await buyerPage.getByRole("radio", { name: /bKash/i }).check();

          // Verify Payment label, copyable number & 4 steps appear
          await expect(buyerPage.getByText("01711000111").first()).toBeVisible();
          await buyerPage.getByLabel("Transaction ID (TrxID)").fill(trxId);
          await buyerPage.getByLabel("Last 4 digits of sending number").fill(last4);
          await buyerPage.getByRole("button", { name: /Place Order/i }).click();
          await buyerPage.waitForURL(/\/orders\/D4-[A-Z0-9-]+.*\?key=/);
          return ((await buyerPage.getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
        } finally {
          await buyerCtx.close();
        }
      };

      const suffix = `${testInfo.project.name.toUpperCase()}${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const orderToApprove = await placeManualBkashOrder(`APP${suffix}`, "4321");
      const orderToReject = await placeManualBkashOrder(`REJ${suffix}`, "8765");

      // Open Admin Orders -> "Payments to check" filter -> Approve first, Reject second
      const mobileMenuBtn = staffPage.getByRole("button", { name: "Open admin navigation" });
      if (await mobileMenuBtn.isVisible()) {
        await mobileMenuBtn.click();
        await staffPage
          .getByRole("dialog", { name: "Admin navigation" })
          .getByRole("button", { name: /^Orders\b/ })
          .click();
      } else {
        await staffPage.locator("aside").getByRole("button", { name: /^Orders\b/ }).click();
      }

      await staffPage.getByRole("button", { name: "Payments to check" }).click();

      // Approve order 1
      await staffPage.getByRole("row", { name: new RegExp(orderToApprove) }).click();
      await staffPage.getByRole("button", { name: "Approve payment" }).click();
      await expect(staffPage.getByText("Payment approved and buyer notified.")).toBeVisible();
      await staffPage.locator("button:has(svg.lucide-x)").click();

      // Reject order 2
      await staffPage.getByRole("row", { name: new RegExp(orderToReject) }).click();
      await staffPage.getByRole("button", { name: "Reject payment" }).click();
      await expect(
        staffPage.getByText("Payment rejected, stock restored, and buyer notified."),
      ).toBeVisible();
    } finally {
      await staffCtx.close();
    }
  });

  test("6. Phase 4 Storefront: real nav links, home H1, mobile product fold & D7 size picker, /cart, /size-guide & guest cancel", async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile";
    const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
    const page = await ctx.newPage();

    try {
      // 4A.2 & 4A.4: Home page has strictly 1 H1, category links, and NO Store Admin / Rail Hero in footer
      await page.goto("/");
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("footer")).not.toContainText("Store Admin");
      await expect(page.locator("footer")).not.toContainText("Rail Hero");

      // 4A.1: Open /pages/faq -> open menu (mobile) or nav (desktop) -> tap Hoodies -> lands on /shop/hoodies
      await page.goto("/pages/faq");
      if (isMobile) {
        await page.getByRole("button", { name: "Open navigation menu" }).click();
        await page
          .getByRole("dialog", { name: "Store navigation" })
          .getByRole("link", { name: /Hoodies/ })
          .click();
      } else {
        await page
          .getByRole("navigation", { name: "Product categories" })
          .getByRole("link", { name: /Hoodies/ })
          .click();
      }
      await page.waitForURL(/\/shop\/hoodies$/);
      await expect(page.getByRole("heading", { level: 1, name: "Hoodies" })).toBeVisible();

      // 4C.1: Product page — sizes unselected by default (D7), no raw SKU/stock count, zero mobile horizontal overflow, Buy button reachable
      await page.goto("/products/chocolate-hoodie");
      const chooseSizeBtn = page.getByRole("button", { name: "Choose a size" });
      await expect(chooseSizeBtn).toBeVisible();
      await expect(page.locator("body")).not.toContainText("15 in stock");
      await expect(page.locator("body")).not.toContainText("SKU:");
      if (isMobile) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBe(false);
        const box = await chooseSizeBtn.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y).toBeLessThan(860);
      }

      // Check size guide link works
      await page.goto("/size-guide");
      await expect(page.getByRole("heading", { level: 1, name: "Size Guide" })).toBeVisible();

      // Back to product -> pick M -> Add to Bag -> open /cart -> checkout -> guest self-cancel
      await page.goto("/products/chocolate-hoodie");
      await page.getByRole("button", { name: "M", exact: true }).click();
      await page.getByRole("button", { name: "Add to Bag" }).click();
      await expect(page.getByRole("button", { name: /Added to Bag/i })).toBeVisible();

      await page.goto("/cart");
      await expect(page.getByRole("heading", { level: 1, name: "Your Bag" })).toBeVisible();
      await page.getByRole("link", { name: /Checkout/i }).click();
      await page.waitForURL(/\/checkout/);

      await page.getByLabel("Full name").fill("Guest Self Cancel");
      await page.getByLabel("Phone number (Bangladesh)").fill("01812345678");
      await page.getByLabel("House, Road, Flat / Street address").fill("Road 3, Banani");
      await page.getByRole("radio", { name: /Cash on Delivery/i }).check();
      await page.getByRole("button", { name: /Place Order/i }).click();

      await page.waitForURL(/\/orders\/D4-[A-Z0-9-]+.*\?key=/);
      await page.getByRole("button", { name: "Cancel order" }).click();
      await expect(page.getByText(/Your order has been cancelled/i)).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test("7. Phase 5 Technical SEO: true 404s, 308 redirects, robots, sitemap parity, canonicals, noindex & JSON-LD", async ({
    request,
    browser,
  }, testInfo) => {
    // Run the full HTTP/DOM SEO crawl once on desktop project so suite stays fast
    if (testInfo.project.name !== "desktop") return;

    // 5.1 & 6.7: True HTTP 404s for unknown products, categories, CMS pages, and draft/unknown blog posts
    for (const badPath of [
      "/products/does-not-exist",
      "/pages/nope",
      "/shop/does-not-exist",
      "/blog/does-not-exist",
      "/blog/how-we-make-a-drop-from-sketch-to-parcel",
    ]) {
      const res = await request.get(badPath);
      expect(res.status(), `${badPath} must return 404`).toBe(404);
    }

    // 5.1: True HTTP 308 redirects for old ?category= links
    const validCatRedir = await request.get("/shop?category=hoodies", { maxRedirects: 0 });
    expect(validCatRedir.status()).toBe(308);
    expect(validCatRedir.headers()["location"]).toMatch(/\/shop\/hoodies$/);

    const unknownCatRedir = await request.get("/shop?category=unknown-xyz", { maxRedirects: 0 });
    expect(unknownCatRedir.status()).toBe(308);
    expect(unknownCatRedir.headers()["location"]).toMatch(/\/shop$/);

    // 5.3: robots.txt allows utility pages so Google sees noindex, disallows /admin & /api/
    const robotsTxt = await (await request.get("/robots.txt")).text();
    expect(robotsTxt).toContain("Disallow: /admin");
    expect(robotsTxt).toContain("Disallow: /api/");
    expect(robotsTxt).not.toContain("Disallow: /checkout");
    expect(robotsTxt).not.toContain("Disallow: /account");

    // 5.4 & 5.2: Crawl every URL in /sitemap.xml -> 200, unique title, unique description, 1 H1, self-canonical, indexable
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).not.toContain("/orders/track");
    const locMatches = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
    expect(locMatches.length).toBeGreaterThanOrEqual(10);

    const seenTitles = new Set<string>();
    const seenDescriptions = new Set<string>();

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      for (const rawUrl of locMatches) {
        const pathname = new URL(rawUrl).pathname;
        const resp = await page.goto(pathname);
        expect(resp?.status(), `${pathname} must return HTTP 200`).toBe(200);

        const title = (await page.title()).trim();
        expect(title.length, `${pathname} missing title`).toBeGreaterThan(5);
        expect(seenTitles.has(title), `Duplicate title "${title}" on ${pathname}`).toBe(false);
        seenTitles.add(title);

        const desc =
          (await page.locator('meta[name="description"]').getAttribute("content"))?.trim() ?? "";
        expect(desc.length, `${pathname} missing description`).toBeGreaterThan(15);
        expect(seenDescriptions.has(desc), `Duplicate description on ${pathname}`).toBe(false);
        seenDescriptions.add(desc);

        const h1Count = await page.locator("h1").count();
        expect(h1Count, `${pathname} must have strictly 1 H1`).toBe(1);

        const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
        expect(canonical, `${pathname} missing canonical`).toBeTruthy();
        const canonicalPath = new URL(canonical!).pathname.replace(/\/$/, "") || "/";
        const expectedPath = pathname.replace(/\/$/, "") || "/";
        expect(canonicalPath, `${pathname} canonical mismatch`).toBe(expectedPath);

        const robotsMeta = await page.evaluate(
          () => document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "",
        );
        expect(robotsMeta.toLowerCase()).not.toContain("noindex");
      }

      // 5.3: Noindex pages have noindex and NO canonical
      for (const noindexPath of ["/cart", "/checkout", "/account", "/orders/track"]) {
        await page.goto(noindexPath);
        const robotsMeta = await page.evaluate(
          () => document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "",
        );
        expect(robotsMeta.toLowerCase(), `${noindexPath} must be noindex`).toContain("noindex");
        expect(await page.locator('link[rel="canonical"]').count()).toBe(0);
      }

      // 5.5: ProductGroup JSON-LD matches visible product name & price
      await page.goto("/products/chocolate-hoodie");
      const ldText = await page.locator('script[type="application/ld+json"]').first().textContent();
      expect(ldText).toBeTruthy();
      const ld = JSON.parse(ldText!);
      const group = ld["@graph"].find((n: { "@type": string }) => n["@type"] === "ProductGroup");
      expect(group).toBeTruthy();
      expect(group.name).toBe("Chocolate Hoodie · 4");
      expect(group.hasVariant.length).toBeGreaterThanOrEqual(4);
      expect(group.hasVariant[0].offers.priceCurrency).toBe("BDT");
      expect(group.hasVariant[0].offers.price).toBe("1700.00");
    } finally {
      await ctx.close();
    }
  });
});
