import { expect, test, type APIRequestContext, type APIResponse } from "@playwright/test";

const E2E_OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "admin@drip4.store";
const E2E_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "E2eTestOwner!2026";
const PRODUCT = "chocolate-hoodie";
const FALSE_ADDRESS = { "X-Forwarded-For": "203.0.113.9", "X-Real-IP": "203.0.113.9" };

const firstPhone = 10_000_000 + (Date.now() % 80_000_000);
let phonesUsed = 0;
/** A new number each time, so only the count of the shopper can stop an order. */
function nextPhone(): string {
  phonesUsed += 1;
  return `018${firstPhone + phonesUsed}`;
}

async function signInAsOwner(request: APIRequestContext): Promise<void> {
  const res = await request.post("/api/auth/login", {
    data: { email: E2E_OWNER_EMAIL, password: E2E_OWNER_PASSWORD },
  });
  expect(res.status()).toBe(200);
}

test.describe.serial("Limits count each shopper, not the whole shop (W0.1)", () => {
  let variantId = "";

  async function putInBag(request: APIRequestContext): Promise<void> {
    const res = await request.post("/api/cart", { data: { variantId, quantity: 1 } });
    expect(res.status()).toBe(200);
  }

  async function order(
    request: APIRequestContext,
    headers: Record<string, string> = {},
  ): Promise<APIResponse> {
    const phone = nextPhone();
    await putInBag(request);
    return request.post("/api/checkout", {
      headers,
      data: {
        customerName: "E2E Limits",
        customerPhone: phone,
        paymentMethodCode: "cod",
        shippingAddress: {
          recipientName: "E2E Limits",
          phone,
          division: "Dhaka",
          district: "Dhaka",
          area: "Dhanmondi",
          streetAddress: "House 1, Road 2",
        },
      },
    });
  }

  test.beforeAll(async ({ playwright, baseURL }) => {
    const owner = await playwright.request.newContext({ baseURL });
    const { product } = await (await owner.get(`/api/products/${PRODUCT}`)).json();
    variantId = product.variants[0].id;
    // Enough pieces for the orders below, so the other browser tests keep their stock.
    await signInAsOwner(owner);
    const stock = await owner.post("/api/admin/inventory", { data: { variantId, delta: 60 } });
    expect(stock.status()).toBe(200);
    await owner.dispose();
  });

  test.afterAll(async ({ playwright, baseURL }) => {
    // Also after a failed test: the other browser tests need the standard numbers.
    const owner = await playwright.request.newContext({ baseURL });
    await signInAsOwner(owner);
    const store = { limit_track_visitor: "20", limit_order_address: "100" };
    expect((await owner.patch("/api/admin/settings", { data: { store } })).status()).toBe(200);
    await owner.dispose();
  });

  test("50 shoppers with different phones order in the same minute", async ({
    playwright,
    baseURL,
  }, testInfo) => {
    // Here all of them share one address, with a ceiling of 100 orders a minute.
    test.skip(testInfo.project.name !== "desktop", "no screen in this test, so once is enough");
    const started = Date.now();
    const answers = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const shopper = await playwright.request.newContext({ baseURL });
        await shopper.get("/api/cart");
        const status = (await order(shopper)).status();
        await shopper.dispose();
        return status;
      }),
    );
    expect(answers).toEqual(Array(50).fill(201));
    expect(Date.now() - started).toBeLessThan(60_000);
  });

  test("one shopper is stopped after 5 orders, also with a false address, and reads when to try again", async ({
    page,
  }) => {
    await page.goto("/");
    await expect
      .poll(async () => (await page.context().cookies()).find((c) => c.name === "drip4_visitor"))
      .toMatchObject({ httpOnly: true, sameSite: "Lax" });

    for (let n = 0; n < 5; n += 1) expect((await order(page.request)).status()).toBe(201);
    expect((await order(page.request, FALSE_ADDRESS)).status()).toBe(429);

    // The piece from the refused order is still in the bag.
    await page.goto("/checkout");
    await page.getByLabel("Full name").fill("E2E Limits");
    await page.getByLabel("Phone number (Bangladesh)").fill(nextPhone());
    await page.getByLabel("Area / Thana", { exact: true }).selectOption("Dhanmondi");
    await page.getByLabel("House, Road, Flat / Street address").fill("House 12, Road 9/A");
    await page.getByRole("radio", { name: /Cash on Delivery/i }).check();
    const placeOrder = page.getByRole("button", { name: /Place Order/i });
    await placeOrder.click();

    await expect(
      page.getByText(/You have placed several orders.*try again in \d+ minutes?\./),
    ).toBeVisible();
    await expect(placeOrder).toBeEnabled();
    await expect(page.getByLabel("Full name")).toHaveValue("E2E Limits");
  });

  test("checkout shows a refused price check and repairs itself; typing an email asks for no price", async ({
    page,
  }) => {
    await page.clock.install();
    let priceChecks = 0;
    let isLimitReached = true;
    await page.route("**/api/checkout/quote", async (route) => {
      priceChecks += 1;
      if (!isLimitReached) return route.continue();
      const error = "That was a lot of changes in a short time. Please try again in 40 seconds.";
      return route.fulfill({ status: 429, json: { error } });
    });
    await putInBag(page.request);
    await page.goto("/checkout");

    const message = page.getByText("That was a lot of changes in a short time.");
    const placeOrder = page.getByRole("button", { name: /Place Order/i });
    await expect(message).toBeVisible();
    await expect(page.getByRole("button", { name: "Updating total…" })).toBeDisabled();

    // Typing during the wait: no request at every letter, and the 10 seconds do not start again.
    const refused = priceChecks;
    await page.clock.fastForward(5_000);
    await page.getByLabel(/Email address/).pressSequentially("buyer@");
    await page.clock.fastForward(1_000);
    await page.waitForTimeout(200);
    expect(priceChecks).toBe(refused);

    isLimitReached = false;
    await page.clock.fastForward(4_000);
    await expect(placeOrder).toBeEnabled();
    await expect(message).toBeHidden();

    // Refused for another delivery choice, then back to the one with a price: nothing is wrong any more.
    isLimitReached = true;
    await page.getByRole("radio", { name: /Studio Pickup/i }).check();
    await expect(message).toBeVisible();
    await page.getByRole("radio", { name: /Home delivery/i }).check();
    await expect(message).toBeHidden();
    await expect(placeOrder).toBeEnabled();
    isLimitReached = false;

    const before = priceChecks;
    await page.getByLabel(/Email address/).pressSequentially("example.com");
    await page.clock.fastForward(1_000);
    await page.waitForTimeout(200);
    expect(priceChecks).toBe(before);
  });

  test("a coupon's answer is not lost while the page waits to ask for the price again", async ({
    page,
  }) => {
    await page.clock.install();
    let answerCoupon = (): void => {};
    const couponMayAnswer = new Promise<void>((resolve) => (answerCoupon = resolve));
    await page.route("**/api/checkout/quote", async (route) => {
      if (route.request().postDataJSON().couponCode) {
        await couponMayAnswer;
        return route.continue();
      }
      const error = "That was a lot of changes in a short time. Please try again in 40 seconds.";
      return route.fulfill({ status: 429, json: { error } });
    });
    await putInBag(page.request);
    await page.goto("/checkout");
    await expect(page.getByText("That was a lot of changes in a short time.")).toBeVisible();

    await page.getByText("Have a coupon, gift card, or points?").click();
    await page.getByPlaceholder(/coupon/i).fill("NOT-A-COUPON");
    await page.clock.fastForward(9_000);
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await page.clock.fastForward(5_000);
    answerCoupon();
    await expect(page.getByRole("alert").filter({ hasText: /NOT-A-COUPON/i })).toBeVisible();
  });

  test("a shopper who asked for too many SMS codes can still type one in", async ({ page }) => {
    await page.request.get("/api/cart");
    const placed = await (await order(page.request)).json();
    const { orderNumber } = placed.order;
    for (let n = 0; n < 3; n += 1) {
      const data = { key: placed.accessKey, action: "send_otp" };
      const sent = await page.request.post(`/api/orders/${orderNumber}/confirm-cod`, { data });
      expect(sent.status()).toBe(200);
    }

    await page.goto(`/orders/${orderNumber}?key=${placed.accessKey}`);
    await page.getByRole("button", { name: "Confirm now via SMS code" }).click();
    await expect(page.getByText(/look in your messages first.*try again in \d+ minutes?\./)).toBeVisible();
    await expect(page.getByPlaceholder("6-digit SMS code")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send a new code" })).toBeEnabled();
  });

  test("the owner changes a limit on the settings screen and it works at once", async ({
    page,
    playwright,
    baseURL,
  }, testInfo) => {
    await signInAsOwner(page.request);
    await page.goto("/admin");
    if (testInfo.project.name === "mobile") {
      await page.getByRole("button", { name: "Open admin navigation" }).click();
      await page
        .getByRole("dialog", { name: "Admin navigation" })
        .getByRole("button", { name: "Store Settings" })
        .click();
    } else {
      await page.locator("aside").getByRole("button", { name: /^Settings\b/ }).click();
    }

    const save = page.getByRole("button", { name: "Save all settings" });
    const saved = page.getByText(/settings saved live/);
    const lookUps = page.getByLabel("Order look-ups by one shopper in 1 minute");
    await expect(lookUps).toHaveValue("20");
    await lookUps.fill("3");
    await save.click();
    await expect(saved).toBeVisible();

    const shopper = await playwright.request.newContext({ baseURL });
    await shopper.get("/api/cart");
    const answers: number[] = [];
    for (let n = 0; n < 4; n += 1) {
      const data = { orderNumber: "D4-NOT-HERE", contact: "01700000000" };
      answers.push((await shopper.post("/api/orders/track", { data })).status());
    }
    await shopper.dispose();
    expect(answers).toEqual([404, 404, 404, 429]);

    // A wrong number in the closed part: that part opens, and the browser points at the field.
    const more = page.getByText("More: limits for one internet connection");
    const ordersTogether = page.getByLabel("Orders in 1 minute", { exact: true });
    await more.click();
    await ordersTogether.fill("0");
    await more.click();
    await expect(ordersTogether).toBeHidden();
    await save.click();
    await expect(ordersTogether).toBeFocused();

    await ordersTogether.fill("100");
    await lookUps.fill("20");
    await save.click();
    await expect(saved).toBeVisible();
  });
});
