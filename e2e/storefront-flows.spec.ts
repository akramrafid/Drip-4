import { expect, test } from "@playwright/test";

test.describe.serial("Core storefront, admin, and guest tracking flows", () => {
  let placedOrderNumber = "";
  const customerPhone = "01712345678";

  test("1. Home -> product -> bag -> checkout -> COD order", async ({ page }, testInfo) => {
    const googleFontRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("fonts.googleapis.com") || url.includes("fonts.gstatic.com")) {
        googleFontRequests.push(url);
      }
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Shop the edit" })).toBeVisible();

    // Open the first piece on the rail and navigate to its full product page
    await page.getByRole("button", { name: "Shop the edit" }).click();
    const fullProductLink = page.getByRole("link", { name: /Open full product page/i });
    await expect(fullProductLink).toBeVisible();
    await fullProductLink.click();

    await page.waitForURL(/\/products\/.+/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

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
  });

  test("2. Staff login -> open order -> change status", async ({ page }) => {
    expect(placedOrderNumber).toMatch(/^D4-/);

    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to Store Admin" })).toBeVisible();

    await page.getByLabel("Staff Email").fill("admin@drip4.store");
    await page.getByPlaceholder("Enter staff password").fill("ChangeMe123!");
    await page.getByRole("button", { name: "Enter Store Admin" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Store Overview" })).toBeVisible();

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

    await page.getByLabel("Order Status").selectOption("completed");
    await page.getByLabel("Fulfillment").selectOption("delivered");
    await page.getByRole("button", { name: "Save order changes" }).click();

    await expect(page.getByText("Order updated and audit logged.")).toBeVisible();
  });

  test("3. Track that order as a guest", async ({ browser }, testInfo) => {
    expect(placedOrderNumber).toMatch(/^D4-/);

    const isMobile = testInfo.project.name === "mobile";
    const guestContext = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
    });
    const guestPage = await guestContext.newPage();

    try {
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
});
