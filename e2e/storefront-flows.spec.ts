import { expect, test } from "@playwright/test";

const E2E_OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "admin@drip4.store";
const E2E_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "E2eTestOwner!2026";

// Minimal 1x1 valid PNG buffer for live upload verification
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe.serial("Core storefront, admin, guest tracking & Phase 1 security flows", () => {
  let placedOrderNumber = "";
  const customerPhone = "01712345678";

  test("1. Home -> product -> bag -> checkout -> COD order (with security headers & zero CSP errors)", async ({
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

    // Fill guest checkout details and submit Cash on Delivery order
    await page.getByLabel("Full name").fill(`E2E Buyer ${testInfo.project.name}`);
    await page.getByLabel("Email address").fill(`buyer-${testInfo.project.name}@example.com`);
    await page.getByLabel("Phone number (Bangladesh)").fill(customerPhone);
    await page.getByLabel("Area / Thana").fill("Dhanmondi");
    await page.getByLabel("House, Road, Flat / Street address").fill("House 12, Road 9/A");

    await page.getByRole("radio", { name: /Cash on Delivery/i }).check();
    await page.getByRole("button", { name: /Place Order/i }).click();

    await expect(page.getByText("Order confirmed")).toBeVisible();
    const receiptHeading = await page.getByRole("heading", { level: 1 }).textContent();
    placedOrderNumber = (receiptHeading ?? "").trim();
    expect(placedOrderNumber).toMatch(/^D4-\d{8}-[A-Z0-9]+$/);
    expect(googleFontRequests).toEqual([]);
    expect(cspViolations).toEqual([]);
  });

  test("2. Staff login (no prefill, old default rejected) -> runtime upload -> order update", async ({
    page,
    request,
  }) => {
    expect(placedOrderNumber).toMatch(/^D4-/);

    // Verify /admin sends Cache-Control: no-store
    const adminPageRes = await page.goto("/admin");
    expect(adminPageRes?.headers()["cache-control"]).toContain("no-store");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in to Store Admin" }),
    ).toBeVisible();

    // Staff email input must NOT be pre-filled
    const emailInput = page.getByLabel("Staff Email");
    await expect(emailInput).toHaveValue("");

    // Old default password must be rejected with 401
    const oldLoginRes = await request.post("/api/auth/login", {
      data: { email: E2E_OWNER_EMAIL, password: "ChangeMe123!" },
    });
    expect(oldLoginRes.status()).toBe(401);

    // Sign in with real E2E owner credentials (getByLabel("Password") works cleanly now)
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
    expect(uploaded.width).toBe(1);
    expect(uploaded.height).toBe(1);

    const mediaRes = await page.request.get(uploaded.url);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()["content-type"]).toBe("image/webp");
    expect(mediaRes.headers()["x-content-type-options"]).toBe("nosniff");

    const nextImgRes = await page.request.get(
      `/_next/image?url=${encodeURIComponent(uploaded.url)}&w=384&q=75`,
    );
    expect(nextImgRes.status()).toBe(200);

    const traversalRes = await page.request.get("/media/..%2Fpackage.json");
    expect(traversalRes.status()).toBe(404);

    // Task 2.14: Saving settings without shipping zone areas/instructions preserves them
    const settingsBeforeRes = await page.request.get("/api/admin/settings");
    expect(settingsBeforeRes.status()).toBe(200);
    const settingsBefore = await settingsBeforeRes.json();
    const dhakaBefore = settingsBefore.shippingZones.find(
      (z: { code: string }) => z.code === "dhaka_metro",
    );
    expect(dhakaBefore.areas.length).toBeGreaterThan(1);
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

    // Navigate to Orders (mobile drawer or desktop sidebar)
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

    // Advance cleanly through Phase 2 strict workflow steps: Confirmed -> Packed -> Shipped -> Delivered -> Completed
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

  test("3. Track that order as a guest (minimized response without street address or email)", async ({
    browser,
  }, testInfo) => {
    expect(placedOrderNumber).toMatch(/^D4-/);

    const isMobile = testInfo.project.name === "mobile";
    const guestContext = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
    });
    const guestPage = await guestContext.newPage();

    try {
      // Also assert raw API omits private address & email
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

  test("4. Checkout quote auto-updates when adding a second hoodie from the bag drawer (Task 2.5)", async ({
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

      // Choose Outside Dhaka: ৳1,700 + ৳150 = ৳1,850
      await page.getByRole("radio", { name: /Outside Dhaka/i }).check();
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
});
