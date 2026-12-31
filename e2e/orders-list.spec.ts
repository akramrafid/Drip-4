import { expect, test, type Page } from "@playwright/test";

const E2E_OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "admin@drip4.store";
const E2E_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "E2eTestOwner!2026";

/** Holds these requests back until the returned function is called, like a slow connection. */
async function holdBack(page: Page, requests: RegExp): Promise<() => void> {
  let letGo = () => {};
  const wait = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(requests, async (route) => {
    await wait;
    await route.continue();
  });
  return letGo;
}

test("Orders list: 50 at a time, and it stays open where it was after a change (W0.2)", async ({
  page,
  isMobile,
}) => {
  const api = page.request;
  const login = await api.post("/api/auth/login", {
    data: { email: E2E_OWNER_EMAIL, password: E2E_OWNER_PASSWORD },
  });
  expect(login.status()).toBe(200);

  // 51 orders, each with an own phone number, and the pieces for them.
  const { product } = await (await api.get("/api/products/chocolate-hoodie")).json();
  const variantId = product.variants[0].id;
  const stock = await api.post("/api/admin/inventory", { data: { variantId, delta: 51 } });
  expect(stock.status()).toBe(200);
  const firstPhone = 10_000_000 + (Date.now() % 80_000_000);
  const customerName = `Long List ${firstPhone}`;
  for (let n = 0; n < 51; n += 1) {
    const phone = `019${firstPhone + n}`;
    const placed = await api.post("/api/admin/orders", {
      data: {
        items: [{ variantId, quantity: 1 }],
        customerName,
        customerPhone: phone,
        paymentMethodCode: "cod",
        shippingAddress: {
          recipientName: customerName,
          phone,
          division: "Dhaka",
          district: "Dhaka",
          area: "Dhanmondi",
          streetAddress: "House 1, Road 2",
        },
      },
    });
    expect(placed.status()).toBe(201);
  }

  await page.goto("/admin");
  if (isMobile) await page.getByRole("button", { name: "Open admin navigation" }).click();
  await page
    .locator(isMobile ? "[role=dialog]" : "aside")
    .getByRole("button", { name: /^Orders\b/ })
    .click();
  await page.getByPlaceholder("Search order #, phone, TrxID…").fill(customerName);
  const rows = page.getByRole("row", { name: customerName });
  const loadMore = page.getByRole("button", { name: "Load more" });
  await expect(loadMore).toBeEnabled(); // The search has answered.
  await expect(rows).toHaveCount(50);

  // The connection breaks: the orders stay on the screen and the shop says what happened.
  const failure = page.getByText("The orders did not load.");
  const tryAgain = page.getByRole("button", { name: "Try again" });
  const nextPage = /admin\/orders\?.*before=/;
  await page.route(nextPage, (route) => route.abort());
  await loadMore.click();
  await expect(failure).toBeVisible();
  await expect(rows).toHaveCount(50);
  await page.unroute(nextPage);
  await tryAgain.click();
  await expect(failure).toBeHidden();

  // The next page is slow, and the filter that was chosen meanwhile fails: the late page must not mix in.
  const status = page.locator("select").filter({ hasText: "All statuses" });
  const completed = /admin\/orders\?.*status=completed/;
  const letPageCome = await holdBack(page, nextPage);
  await page.route(completed, (route) => route.abort());
  await loadMore.click();
  await status.selectOption("completed");
  await expect(failure).toBeVisible();
  letPageCome();
  await expect(loadMore).toBeDisabled(); // No longer "Loading…", and these are not the completed orders.
  await expect(failure).toBeVisible();
  await expect(rows).toHaveCount(50);
  await page.unroute(completed);
  await tryAgain.click();
  await expect(page.getByText("No orders match this view")).toBeVisible();
  await expect(failure).toBeHidden();
  await status.selectOption("all");
  await expect(rows).toHaveCount(50);

  await loadMore.click();
  await expect(rows).toHaveCount(51);
  await expect(page.getByText("51 shown")).toBeVisible();
  await expect(loadMore).toBeHidden();

  const confirmCod = page.getByRole("button", { name: "Confirm COD" });
  const confirmed = page.getByText("COD order confirmed and buyer notified.");
  const closeOrder = page.getByRole("button", { name: "Close order" });
  const nothingFound = page.getByText("No orders match this view");
  await rows.last().click();
  await confirmCod.click();
  await expect(confirmed).toBeVisible();
  await expect(rows.last()).toContainText("processing");
  await expect(rows).toHaveCount(51);
  await closeOrder.click();
  await status.selectOption("completed");
  await expect(nothingFound).toBeVisible();
  await status.selectOption("all");
  await expect(rows).toHaveCount(50);

  // "Load more" while the reload after a change is on its way: the reload must not cut the list back.
  const firstPage = /admin\/orders\?(?!.*before=)/;
  const letReloadCome = await holdBack(page, firstPage);
  const reloadAsked = page.waitForRequest(firstPage);
  await rows.first().click();
  await confirmCod.click();
  await expect(confirmed).toBeVisible();
  await closeOrder.click();
  await reloadAsked;
  await loadMore.click();
  await expect(rows).toHaveCount(51);
  letReloadCome();
  await expect(rows.first()).toContainText("processing"); // The reload is here.
  await expect(rows).toHaveCount(51);

  // A slow answer to a change must not bring back the list of an older filter.
  await rows.nth(1).click();
  const letChangeCome = await holdBack(page, /confirm-cod$/);
  await confirmCod.click();
  await closeOrder.click();
  await status.selectOption("completed");
  await expect(nothingFound).toBeVisible();
  const reload = page.waitForRequest(firstPage);
  letChangeCome();
  expect((await reload).url()).toContain("status=completed");
  await expect(rows).toHaveCount(0);
});
