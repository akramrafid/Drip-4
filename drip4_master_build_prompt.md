# DRIP 4: Master Build Prompt

Version 1.0, 29 December 2026. Written against commit `1b6b7f6` of `akramrafid/Drip-4`.

## How to use this file (for the owner)

1. Put this file in the root of the repo on your computer, beside `AGENTS.md`. **Do not push it to GitHub yet.** The repo is public, and this file lists security problems that are still open. Make the repo private first, or keep the file out of Git until Phase 1 is finished and live.
2. Open the repo in your coding agent (Claude Code, Antigravity or similar) and paste this:

   ```text
   Read drip4_master_build_prompt.md from start to end. Do Phase 0 only. Then stop and report in the format of section 13.
   ```

3. Read the report. If it is good, send `Go ahead with Phase 1.` Do the same for every phase. Phase 4 is big, so run it in parts: 4A, 4B, 4C, 4D, 4E.
4. Start a new chat for each phase. The agent keeps its notes in `docs/PROGRESS.md`, so nothing is lost. If a chat stops halfway, open a new one and send `Continue from docs/PROGRESS.md.`
5. Fill in section 3 with your client. Blank rows have a safe default, so work can start today. Rows marked **launch** must be settled before the store opens.

**The rest of this file is for the coding agent.**

---

## 1. Your role and your goal

You are a senior full-stack engineer. You have built and run online stores for many years. You know technical SEO, checkout design, and how people in Bangladesh shop: on a phone, with cash on delivery, bKash or Nagad, and a courier.

You are continuing a store that already exists. You are not starting a new one.

**Goal:** turn the current DRIP 4 code into a live store that:

- is safe to open to the public;
- takes real orders with no money or stock mistakes;
- is easy to buy from on a normal Android phone;
- can be found and understood by Google and by AI search;
- can be run every day by a small team with no developer.

**When two things pull against each other, use this order:**

1. Customer money and private data
2. Correct orders and stock
3. Easy buying on a phone
4. SEO
5. Comfort for the shop staff
6. New features

---

## 2. Rules

### 2.1 How to work

- Read `AGENTS.md` first. Then read the matching guide in `node_modules/next/dist/docs/` before you use any Next.js API. This is Next.js 16.5.3 and it differs from older versions:
  - `middleware.ts` is now `proxy.ts`.
  - `cacheComponents: true` is on. Reading the clock with `new Date()` while a page prerenders logs an error.
  - `notFound()` inside a streamed page still sends HTTP status 200.
  - `revalidateTag()` needs a second argument. `updateTag()` works only in Server Actions.
  - `priority` on `next/image` is deprecated. Use `preload`.
  - `NEXT_PUBLIC_*` values are fixed at build time.
  - Files added to `public/` after the build are not served.
- If this file and the code disagree, trust the code and say so in your report.
- Do one phase at a time. Stop at the end, report, and wait for "go ahead".
- For every bug: write a test that fails, fix the bug, show the test passing.
- Make small commits, one topic each, in the style the repo already uses (`feat:`, `fix:`, `chore:`).
- Work on a branch, never straight on `main`.
- Keep two files up to date so a new chat can continue: `docs/PROGRESS.md` (done, open, next) and `docs/DECISIONS.md` (choice, reason, date).
- Before every database change: run `npm run db:backup`, edit `db/schema.ts`, run `npm run db:generate`, then read the SQL it made. Drizzle does not write "down" migrations, so the backup is the way back. A migration must keep all existing rows.
- Add a new package only when it is really needed. Say why, and check that it supports React 19 and Next.js 16.

### 2.2 What you must keep

- The look: white gallery style, Geist font, D4 logo, black pill buttons, thin borders, lots of empty space, the theme presets (`gallery`, `warm`, `obsidian`), and the light and dark admin.
- The 3D clothing rail as the first thing on the home page. It is what makes this store different.
- The stack in section 4.1.
- Money as whole numbers in paisa (`*_minor`, BDT × 100). No decimals in money maths.
- The server decides every price, fee, discount and total. The browser only shows them.
- The 18 tests that pass today.

### 2.3 What you must never do

- Never rebuild the project from zero. Never swap the framework, the database library or the design system.
- Never invent facts. This covers reviews, ratings, sales numbers, "only 2 left", countdown timers, fabric weight, size measurements, delivery promises, legal text, phone numbers, search volumes and test results. If a fact is missing, hide that block from shoppers and list the fact in your report.
- Never put secrets, live keys or real customer data in the repo, in logs or in screenshots.
- Never push this file, or notes about open security problems, to a public repo before Phase 1 is finished.
- Never mark an order as paid because the browser came back to a success page.
- Never deploy, change DNS, use live payment keys, send real SMS or email, run ads, or delete data without a clear yes from the owner in chat.
- Never say something works unless you ran it. Show the command and the result.

### 2.4 When to ask and when to decide

- **Ask** when the choice costs money, touches live customers, deletes data, changes a price or a policy, or needs a fact only the client knows.
- **Decide** everything else yourself. Pick the simple option and write it in `docs/DECISIONS.md`.

---

## 3. Facts needed from the client

Ask for all of these in one message. Do not wait for them. Use the default until the client answers.

| # | Fact | Client's answer | Default until then | Needed for |
|---|---|---|---|---|
| 1 | Final domain name |  | `http://localhost:3000` | **launch** |
| 2 | Legal business name, address, trade licence number, DBID if they have one |  | Hide the block | **launch** |
| 3 | Real support phone, WhatsApp number, email, opening hours |  | Hide. The repo has made-up ones: `+880 1700-000000`, `support@drip4.store` | **launch** |
| 4 | bKash and Nagad numbers, and the type of each (Merchant or Personal) |  | Keep that payment method off | **launch**, if used |
| 5 | SSLCommerz store ID and password (sandbox first, then live) |  | Method off | 3.5 |
| 6 | bKash API keys, only if they want automatic bKash |  | Method off | 3.6 |
| 7 | Courier account (Steadfast, Pathao or RedX) and pickup address |  | Staff type the tracking number by hand | 3.8 |
| 8 | Which areas count as "Inside Dhaka" (Savar? Keraniganj?) |  | Dhaka North and South city only | 3.2 |
| 9 | Chest, length, shoulder and sleeve for every product in S, M, L, XL |  | Hide the size chart | **launch** |
| 10 | Fabric, GSM, care steps and country of make for each product |  | Hide | 4C |
| 11 | Height of each model and the size worn in the photos |  | Hide | 4C |
| 12 | Return rules: who pays the delivery, sale items, how fast refunds are paid, how they are paid |  | 7 days, unworn, tags on (as in the repo) | **launch** |
| 13 | COD rules: may the buyer open the parcel before paying? Any advance for outside Dhaka? |  | No advance. Say nothing about opening the parcel | 3.7 |
| 14 | SMS provider and sender name. Email sending domain |  | Messages stay in the local log | 3.10 |
| 15 | GA4 ID, Meta Pixel ID, Search Console and Merchant Center access |  | Load no tags | Phase 8 |
| 16 | Facebook, Instagram, TikTok and YouTube links |  | Hide | 4A |
| 17 | Logo as SVG or a large PNG. The repo copy is only 108×126 px |  | Use the current PNG | 4A |
| 18 | Clean photos to replace the ones in task 6.1 |  | Remove the bad ones | **launch** |
| 19 | Proof that the client owns the "Adrenaline" and "Bredrin" prints and has the models' permission for the photos |  | Ask. Do not guess | **launch** |
| 20 | Exact words of the red cuff embroidery on the two sweaters |  | Say only "red script embroidery" | 6.1 |
| 21 | Are the clothes for men, women or both? |  | Do not say "men's" anywhere | Phase 6 |
| 22 | Do they sell the DRIP 4 cargo pants the models wear? |  | Leave them out | later |
| 23 | Site language: English only, or English and Bangla |  | English, in simple words | Phase 4 |

---

## 4. What exists today

These facts were read from the code or tested on a production build on 29 December 2026.

### 4.1 Stack (do not change)

Next.js 16.5.3 (App Router, Turbopack, `cacheComponents` and `partialPrefetching` on), React 19.3.1, TypeScript 5, Tailwind 4.3.3, shadcn with `@base-ui/react`, `lucide-react`, Zod 4, Drizzle ORM 0.45 with `better-sqlite3` (one SQLite file), Vitest 5, ESLint 10. It was tested on Node 22.

### 4.2 Already built: improve it, do not rebuild it

- **Shop:** 3D rail home, catalog with filters and search, product page with gallery, reviews and wishlist, bag drawer, guest checkout, order tracking, customer account.
- **Orders:** server-side pricing, safe repeat of the same order (idempotency key), stock ledger, 15-minute stock hold, coupons, gift cards, loyalty points, refunds, return requests.
- **Admin:** 14 tabs, 5 staff roles with permissions, audit log, optional two-step login, CSV import and export, reports, feature flags, printable invoice.
- **Links to other systems:** partner API `/api/v1/*`, signed outbound webhooks, email through Resend, a general SMS webhook, courier code for Steadfast and RedX.
- **Pages from the admin:** About, Shipping & Returns, FAQ, Contact, Privacy Policy, Terms.

### 4.3 Code map

| Path | Job |
|---|---|
| `app/` | Pages and 51 API route files |
| `components/site-header.tsx`, `components/store-shell.tsx` | Header, search, bag drawer, footer, shared store state |
| `components/product-rail-gallery-demo.tsx`, `components/ui/product-rail-gallery.tsx` | Home page and the 3D rail |
| `components/shop-client.tsx`, `components/product-detail-client.tsx`, `components/checkout-client.tsx` | Catalog, product page, checkout |
| `components/account-client.tsx`, `components/order-track-client.tsx` | Account, order tracking |
| `components/admin/` | The admin shell and the panels for its 14 tabs |
| `lib/domain/` | Business rules: catalog, cart, orders, inventory, pricing, promotions, returns, reviews, reports, auth, roles |
| `lib/adapters/` | Payments, couriers, notifications |
| `lib/http/request.ts` | Login check, permission check, IP, error replies |
| `db/schema.ts`, `db/seed.ts`, `db/migrations/` | 38 tables, start data, migrations |
| `tests/` | 18 tests in 4 files |
| `docs/` | Admin guide, API reference, runbook |

### 4.4 Shop data now

| Slug | Name | Price | Category |
|---|---|---|---|
| `black-full-sleeve` | Black Full Sleeve · Adrenaline | ৳999 | `full-sleeves` |
| `white-full-sleeve` | White Full Sleeve · Adrenaline (off-white) | ৳999 | `full-sleeves` |
| `chocolate-hoodie` | Chocolate Hoodie · 4 | ৳1,700 | `hoodies` |
| `bredrin-black-hoodie` | Bredrin Black Hoodie | ৳999 | `hoodies` |
| `blue-pullover-sweater` | Blue Pullover Sweater | ৳1,000 | `knitwear` |
| `yellow-pullover-sweater` | Yellow Pullover Sweater | ৳1,000 | `knitwear` |

Each product has 4 sizes (S, M, L, XL), so 24 variants. Every variant's colour is saved as "Standard".

| Rule | Value now |
|---|---|
| Inside Dhaka | ৳80, free from ৳3,000, 1–2 business days |
| Outside Dhaka | ৳150, free from ৳4,000, 3–5 business days |
| Studio pickup | Free, ready within 24 hours |
| Payment on | Cash on delivery, manual bKash, manual Nagad |
| Payment off | Manual bank transfer, SSLCommerz |
| Tax | Off |
| Returns | 7 days, unworn, with tags |
| Loyalty | 1 point for each ৳100. 1 point = ৳1 |

### 4.5 Commands and known quirks

```bash
npm ci
npm run dev
npm run build
npm start           # needs a build first
npm test            # 18 pass
npm run lint        # 0 errors, 15 warnings, all about raw <img>
npx next typegen    # run this before tsc on a fresh clone
npx tsc --noEmit    # without typegen it says: Cannot find name 'LayoutProps'
npm run db:backup   # copies the database into ./backups
npm run db:generate # writes a migration after you edit db/schema.ts
npm run db:seed     # runs migrations and adds the start data
```

- The build downloads Geist from Google Fonts, so it fails with no internet. Task 0.5 fixes this.
- `README.md` is still the default create-next-app text and suggests Vercel. See decision D1.

---

## 5. Decisions already made

Follow these. If you think one is wrong, say why in your report, but do not change it yourself.

| # | Decision | Reason |
|---|---|---|
| D1 | Host on one small server (VPS) with a permanent disk and HTTPS. Run one Node process. | The app writes a SQLite file and image files to disk. A host with no permanent disk, such as Vercel functions, would lose them. If the owner wants Vercel, stop and plan a move to Postgres and object storage first. |
| D2 | Category pages live at `/shop/full-sleeves`, `/shop/hoodies`, `/shop/knitwear`. Product pages stay at `/products/[slug]`. | Each category needs its own page to rank. Each product must have only one URL. [A1] |
| D3 | Each colour stays its own product and page. Link them with colour buttons. | They already have their own photos, stock and URL. |
| D4 | Guest checkout is the main path. Phone is the main key. Email is optional. | Faster on a phone, and couriers work by phone number. |
| D5 | Payment order: COD, then manual bKash and Nagad, then SSLCommerz after its sandbox tests pass. | The store can open with what already works. |
| D6 | The rail stays first on the home page. Normal HTML sections go under it. | Keeps the brand feel and gives Google and shoppers something to read and click. |
| D7 | No size is chosen when a product page opens. | A wrong default size leads to exchanges and refused parcels. |
| D8 | The bag stays a drawer. Add a real `/cart` page that uses the same component. | Needed for reminder links and for people who refresh. [H1] |
| D9 | New and changed shopper text goes in `lib/copy/`. | Makes Bangla possible later. |

---

## 6. Phases

**How to read a task**

- **[tested]** means the problem was seen on a production build or by calling the code directly.
- **[code]** means it was found by reading the code. Prove it with a failing test before you fix it.
- **[new]** means the feature does not exist yet.
- Numbers like 2.5 are tasks. Layout 1–9 are in section 7, SEO 1–7 in section 8, Copy 1–8 in section 9.
- Tags like [A3] or [H5] point to the sources in section 14.

**All phases**

| Phase | What the store gains | Size |
|---|---|---|
| 0 | Tests, a clean start, builds that do not need Google | Small |
| 1 | Safe to put online | Medium |
| 2 | Correct totals, stock and refunds | Large |
| 3 | A checkout that fits Bangladesh | Large |
| 4 | Pages that help people buy (4A to 4E) | Large |
| 5 | Pages that Google can read and rank | Medium |
| 6 | Honest photos and clear words | Medium |
| 7 | Daily work without a developer | Large |
| 8 | Tracking, feeds, reminders, reviews | Medium |
| 9 | Speed, hosting, backups, launch | Medium |

**Fast path for this winter.** Hoodies and sweaters sell in the cold months. If the client wants to open quickly, do this list first, open the store, then finish the rest:

> Phases 0, 1 and 2. Tasks 3.1 to 3.4, 3.7, 3.9 and 3.10. Parts 4A to 4D. Tasks 5.1 to 5.4, 6.1, 6.2, 6.6, 7.12 and 9.4 to 9.7. Then the launch checklist in section 12.

**A phase is done only when** every "Done when" line is true, lint, types, unit tests, build and browser tests all pass, and `docs/PROGRESS.md` is up to date.

---

### Phase 0. Safe starting point (no new features)

**0.1 Record the starting state.** Run every command in section 4.5 and save the results in `docs/PROGRESS.md`. If a result differs from section 4.5, tell the owner before you go on.

**0.2 Add scripts** to `package.json`:

- `typecheck`: `next typegen && tsc --noEmit`
- `test:e2e`: `playwright test`
- `check`: lint, typecheck, test, build, in that order

Add an `engines` field and an `.nvmrc` so everyone uses the same Node version.

**0.3 Add browser tests** with Playwright. Use two screens: phone 390×844 and desktop 1440×900. Run them against a production build with a temporary `DATABASE_PATH`, never the real database. First three flows:

1. Home → product → bag → checkout → COD order.
2. Staff login → open that order → change its status.
3. Track that order as a guest.

**0.4 Add a GitHub Actions workflow** that runs `check` and the browser tests on every push and pull request. Use fake test values only.

**0.5 Host the font yourself.** Replace `next/font/google` in `app/layout.tsx` with the `geist` package and keep the same CSS variable names. This was tried on a copy of this repo and it built with no call to Google. Geist has no ৳ sign and no Bangla letters (checked in the font file), so also host a Bangla font such as Noto Sans Bengali and set it as the second font. Then prices look the same on every phone.

**0.6 Clean up.** Write a real `README.md` (what it is, how to run, test and deploy). Remove the unused starter files `public/next.svg`, `vercel.svg`, `window.svg`, `globe.svg` and `file.svg` after you check that nothing uses them. The 19 files in `Assets/` are exact copies of `public/lookbook/`. Ask the owner before you delete them.

**0.7 Create** `docs/PROGRESS.md` and `docs/DECISIONS.md`. Copy the table from section 5 into the second one.

---

### Phase 1. Safety, privacy and files

The repo is public, so treat everything written in it as known to everyone.

**1.1 The default owner password works on a live build. [tested]**

- **Problem:** `admin@drip4.store` with `ChangeMe123!` logs in on a production build. The password is written in `db/seed.ts`, `.env.example` and `docs/ADMIN_GUIDE.md`. `ensureSeededOnce()` in `lib/domain/catalog-service.ts` creates this owner by itself on the first page view. The login box in `components/admin/admin-shell.tsx` already has the email typed in.
- **Do:** In production, a page view must never seed data. Make seeding a deploy step. Refuse to create an owner unless `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD` are set, the password has 12 or more characters, and it is not the old default. Add `npm run admin:create` to create or reset an owner. Force a new password at first login. Remove the default password from the docs and the email from the login box.
- **Tell the owner now:** if any copy of this store is already online, change that password today.
- **Done when:** a new production database has no owner until the script runs, and the old login returns 401.

**1.2 Secret keys have a built-in fallback. [code]**

- **Problem:** `lib/domain/auth.ts` and `lib/domain/integrations-service.ts` use a fixed secret when `AUTH_SECRET` is missing. The payment webhook in `lib/adapters/payments/index.ts` falls back to `AUTH_SECRET`.
- **Do:** Create `lib/env.ts` that checks all settings with Zod. Call it from `instrumentation.ts` → `register()`, so the server stops at start with a clear message but `next build` still runs without real secrets. In production, refuse a missing, short (under 32 characters) or example `AUTH_SECRET`, and refuse a `NEXT_PUBLIC_SITE_URL` that is localhost or not HTTPS. Allow localhost only when `APP_ENV=test`, so the browser tests can still run a production build. Remove every fallback.
- **Done when:** a production start with a bad value stops and names the setting.

**1.3 An admin can make themself owner. [tested]**

- **Problem:** `PATCH /api/admin/staff` with `role: "owner"` returned 200 for an `admin`.
- **Do:** Only an owner can create, change or remove an owner. Nobody can change their own role. The last active owner cannot be removed. When a role, password or active state changes, end that person's sessions.
- **Done when:** a test covers every role against every one of these actions.

**1.4 Staff can read password reset links. [tested]**

- **Problem:** `GET /api/admin/notifications` needs only `settings:read`, which `store_manager` has. It returns `bodyPreview`, which holds the owner's live reset link.
- **Do:** Never save reset links or codes in `notification_logs`. In local development, print the link in the server console only. Change `retryNotificationLog()` too: it now resends the preview, which is cut at 1,200 characters. Build the message again from the template instead.
- **Done when:** no API reply and no database row holds a usable link.

**1.5 Reviewers' emails are public. [tested]**

- **Problem:** `listApprovedProductReviews()` returns every column, so the email shows up in `GET /api/products/[slug]/reviews` and in the product page HTML. The page also says "verified review(s)" for buyers who were never checked.
- **Do:** Return only id, name, rating, title, text, date and `verifiedPurchase`. Show "Verified buyer" only when it is true. The summary should say "from 3 reviews".
- **Done when:** a test finds no reviewer email in the API reply or in the page HTML.

**1.6 The dashboard shows private data to stock staff. [tested]**

- **Problem:** `GET /api/admin/overview` checks only `admin:access`. An `inventory_staff` user got revenue and customer phone numbers, while `/api/admin/orders` correctly gave them 403.
- **Do:** Build each part of the reply by permission: `reports:read` for money, `orders:read` and `customers:read` for orders and people, `inventory:read` for stock. Hide the missing cards in the UI.
- **Done when:** a test per role checks exactly which fields come back.

**1.7 The login limit can be skipped. [tested]**

- **Problem:** `getClientIp()` in `lib/http/request.ts` trusts the first `X-Forwarded-For` value. From one address, 26 wrong logins gave 6 blocks. With fake addresses, 26 gave none. The counters live in memory, so a restart clears them. `/api/cart`, `/api/checkout/quote` and `/api/checkout/reserve` have no limit at all.
- **Do:** Trust the proxy header only when `TRUST_PROXY=true`, and read the value your own proxy added. Add a second limit per account: after 5 wrong tries, wait, and make the wait longer each time. Cover the two-step code as well. Keep the counters in the database. Add limits to the three open endpoints, because a bot could hold all the stock.
- **Done when:** the same test with fake addresses is blocked, and a restart does not reset the limit.

**1.8 A product name can break the page. [tested]**

- **Problem:** `app/products/[slug]/page.tsx` prints raw `JSON.stringify(jsonLd)`. A product name with `</script>` in it closes the tag.
- **Do:** Create one helper for all structured data. It must run `.replace(/</g, "\\u003c")`, as the installed guide `guides/json-ld.md` shows.
- **Done when:** a product named `</script><b>x` shows as plain text and the data still parses.

**1.9 Uploaded photos do not show on a live build. [tested]**

- **Problem:** The upload returns 201, but the photo URL returns 404. `app/api/admin/upload/route.ts` writes into `public/uploads`, and Next.js serves only the files that were in `public/` at build time.
- **Do:** Save to `UPLOAD_DIR` (default `./data/uploads`) and serve through a new route `app/media/[...path]/route.ts`. Appendix A has a version that was tested on this repo. On upload, use `sharp` to turn the photo the right way up, limit it to 2,000 px, save it as WebP and drop hidden data such as GPS. Save the width and height.
- **Done when:** a photo uploaded while the server runs shows on the product page, `next/image` can resize it, and `/media/../` paths return 404.

**1.10 Raw database errors reach the user. [tested]**

- **Problem:** Saving a used SKU shows `UNIQUE constraint failed: product_variants.sku`. A used category name does the same. `handleApiError()` sends any error text with status 400.
- **Do:** Turn known errors into plain words ("This SKU is already used"). For unknown errors, reply 500 with "Something went wrong. Please try again." and a short ID, and log the details on the server only.
- **Done when:** no API reply contains SQL words, file paths or stack traces.

**1.11 Shop settings leak and accept anything. [tested]**

- **Problem:** `PATCH /api/admin/settings` saves any key. The public `GET /api/products` returns the whole settings table.
- **Do:** Allow only a fixed, typed list of keys. Add `getPublicStoreSettings()` that returns only the keys shoppers need.
- **Done when:** an unknown key is refused, and the public reply matches the fixed list exactly.

**1.12 Order tracking shows too much. [tested]**

- **Problem:** An order number and the last 6 digits of the phone return the full address and email. If the saved phone has no digits, any 6 digits open the order.
- **Do:** Build the phone helper from task 3.1 now and compare the full number. Return only status, dates, items, courier, and a masked name and phone. Full details need a login. Phase 3 adds a private link for guests.
- **Done when:** a test proves both cases.

**1.13 Webhooks can point anywhere. [code]**

- **Problem:** `createWebhookEndpoint()` accepts `http` and any host, so the server can be made to call its own private network.
- **Do:** Allow HTTPS only. Block private and local addresses after the DNS lookup. Do not follow redirects. Keep a 5-second limit.
- **Done when:** tests for `localhost`, `10.x`, `169.254.x` and a redirect all fail safely.

**1.14 Add basic web protection. [new]**

- **Do:** Add security headers: a content security policy (report-only first, then on), `nosniff`, `Referrer-Policy`, no framing, and HSTS once HTTPS is live. Send `no-store` for `/admin`, `/account` and `/api/admin`. Require the two-step login for `owner` and `admin` in production. The TOTP code already exists in `lib/domain/totp.ts`.
- **Done when:** a browser test finds the headers and no blocked file on the main pages.

---

### Phase 2. Money, stock and order rules

**2.1 Cancelling does not give things back. [tested]**

- **Problem:** After a cancel, a ৳2,000 gift card stayed at ৳417, the coupon use stayed at 1, and 17 earned points stayed.
- **Do:** Write one function that reverses an order's benefits: gift card money, coupon use, points spent and points earned. Use it for cancel, full refund, failed payment and expired payment. Running it twice must change nothing the second time.
- **Done when:** a test places an order with a coupon, a gift card and points, cancels it twice, and finds every balance exactly as it was.

**2.2 Points are given before payment. [tested]**

- **Problem:** An unpaid COD order gets loyalty points at once.
- **Do:** Give points when the order is delivered and paid. Tell the shopper "You will get 17 points after delivery".
- **Done when:** a new COD order adds 0 points, and marking it delivered and paid adds them once.

**2.3 Orders paid by gift card cannot be refunded. [tested]**

- **Problem:** The refund fails with "Refund exceeds refundable balance (৳0 remaining)."
- **Do:** Refund the cash part by the payment method and the gift card part back to the card. Save both parts.
- **Done when:** orders paid by card only, by cash only and by both can each be refunded in full and in part.

**2.4 Returns and exchanges do not work fully. [tested and code]**

- **Problem:** "Received" with restock ticked but no refund does not change the stock (9 before, 9 after). `exchangeSize` is saved but no code uses it. The account form never sends items or a size. A return can be asked for before delivery, and the window is really the return days plus 30, counted from the order date. Guests cannot ask at all.
- **Do:** Use these steps: requested → approved → received → refunded, exchanged or rejected. Let the buyer pick items, quantity, reason and a new size. Restock when the item is received in good condition. An exchange holds the new size and makes a linked ৳0 order. Count the window from the delivery date. Guest returns come with the private link in task 3.9.
- **Done when:** tests cover a refund, an exchange, a rejected return, and a return after the window.

**2.5 The checkout total can be wrong. [tested]**

- **Problem:** One hoodie (৳1,700), choose Outside Dhaka: ৳1,850. Add a second from the bag drawer. The button still says ৳1,850 but the right total is ৳3,550. The cause is `activeTotals = quoteTotals ?? fallbackPreviewTotals` in `components/checkout-client.tsx`.
- **Do:** Tie each quote to the bag, address and codes it was made for. When any of them changes, turn off the button and get a new quote. Send the total the shopper saw with the order. If the server total differs, reply 409 with the new total and ask the shopper to confirm.
- **Done when:** a browser test repeats these steps and sees ৳3,550.

**2.6 Re-opening an order does not take the stock again. [tested]**

- **Problem:** Stock 10, order 9, cancel 10, re-open still 10. `updateOrderAdmin()` allows any status change.
- **Do:** Allow only the moves in this table. Re-opening takes the stock again in the same transaction, or fails if there is none.

  | Step shown to staff | Saved as (values that already exist) | Allowed next |
  |---|---|---|
  | Waiting | `pending_payment` or `on_hold` | Confirmed, Cancelled, Failed |
  | Confirmed | `processing` + `unfulfilled` | Packed, Cancelled |
  | Packed | `processing` + `packing` | Shipped, Cancelled |
  | Shipped | `processing` + `shipped` | Delivered, Returned to shop |
  | Delivered | `processing` + `delivered` | Completed, Returned to shop |
  | Completed | `completed` | Returned to shop, through a return request only |
  | Returned to shop | fulfilment `returned` | Refunded, or Cancelled if nothing was paid |
  | Cancelled or Failed | `cancelled`, `failed` | Confirmed, by an owner or admin only, and the stock is taken again |
  | Refunded | `refunded` | Nothing |

- **Done when:** a test tries every move that is not in the table and each one is refused.

**2.7 Failed or left online payments keep the stock. [tested]**

- **Problem:** Stock 14, order 13, payment failed, still 13. An online order that is never paid keeps its stock for ever.
- **Do:** On a failed payment, put the stock back and run the function from 2.1. Cancel unpaid online orders automatically after 30 minutes (make the time a setting).
- **Done when:** a failed payment and an expired one both bring the stock back to 14.

**2.8 Courier booking can mislead a buyer. [tested]**

- **Problem:** With no courier keys, `mode: "auto"` in `lib/adapters/couriers/index.ts` makes a fake parcel, marks the order as shipped and messages the buyer a fake number such as `SF-SBX-15A4D5`. It did this for a bKash order that was not checked yet. Clicking twice made 2 parcels and 2 messages. If a live reply has no tracking number, the code makes one up.
- **Do:** Test mode must never change an order or message a buyer, and must not exist in production. Block shipping when the order is cancelled or a prepaid payment is not verified. Allow one active parcel per order. Never make up a tracking number: show "Needs checking" to staff.
- **Done when:** tests cover all four cases.

**2.9 One bKash TrxID works for two orders. [tested]**

- **Do:** Trim it, make it upper case, and allow each ID once per payment provider. Tell the shopper "This TrxID was already used". Ask the client for sample IDs before you add a strict length rule.
- **Done when:** the second order with the same ID is refused, also with small letters or spaces.

**2.10 Order numbers can clash. [code]**

- **Problem:** `generateOrderNumber()` uses 4 random hex characters a day, and a clash makes the order fail. By maths, the chance of at least one clash in a day is about 7% at 100 orders, 26% at 200 and 50% at 300.
- **Do:** Use 6 random characters with no look-alikes (no 0, O, 1, I). If it clashes, try again up to 5 times. Old numbers must keep working.
- **Done when:** a test forces a clash and the order still goes through.

**2.11 Days are counted in UTC, not Dhaka time. [tested]**

- **Problem:** 1:30 AM on 30 December in Dhaka counts as 29 December. A sale that "ends 30 December" stops at 6:00 AM that day.
- **Do:** Add `lib/domain/dates.ts` with helpers for `Asia/Dhaka` (day key, start of day, end of day). Use them in `lib/domain/orders-service.ts`, `lib/domain/reports-service.ts`, `app/api/admin/overview/route.ts`, `components/admin/reports-panel.tsx`, `components/admin/products-panel.tsx`, and for coupon dates. Store times in UTC as today.
- **Done when:** tests use 01:30 and 23:30 Dhaka time.

**2.12 Sale prices show wrongly. [tested]**

- **Problem:** A sale planned for next week already shows a crossed-out price that equals the current price. The cause is the check in `components/product-detail-client.tsx`.
- **Do:** The server sends `isOnSale` and `compareAtPriceMinor`. Cross out a price only while the sale is on.
- **Done when:** tests cover before, during and after a sale.

**2.13 Old prices stay in the product tags. [tested]**

- **Problem:** The first tag of every product is its price as text. After a price change to ৳1,299 the tag still said ৳999.
- **Do:** Remove prices from `details` in `lib/catalog.ts` and from saved products with a data migration.
- **Done when:** a price change leaves no old price anywhere on the product page.

**2.14 Saving Settings deletes delivery areas. [tested]**

- **Problem:** Each save sets every zone's `areas` to `["*"]` and its `instructions` to empty, because the form does not send them.
- **Do:** A missing field must keep its old value. Show both fields in the form.
- **Done when:** saving the form without changes leaves every zone exactly as it was.

**2.15 Deleting a product deletes its history. [code]**

- **Problem:** `deleteAdminProduct()` removes the row and, with it, reviews and stock history.
- **Do:** Make "Archive" the normal action (the status `archived` already exists). Allow a real delete only for drafts that were never ordered.
- **Done when:** an archived product leaves the shop, but its orders, reviews and stock history stay.

**2.16 Smaller rules.**

- A first-order coupon counts cancelled orders as orders. Ignore cancelled and failed ones. [code]
- `GET /api/cart` saves a row for every visitor: 20 visitors who only looked made 20 rows. Save a cart only when something is added. Delete empty and old guest carts daily. [tested]
- `statusToneFor()` in `components/admin/admin-ui.tsx` paints "unpaid" and "inactive" green, because it looks for "paid" and "active" inside the word. Use an exact list. [tested]
- "Show in footer" for pages does nothing. `listPublishedFooterPages()` has no filter, and the sitemap uses the same function. Split it into two functions. [tested]
- **Done when:** each of these four rules has its own test.

---

### Phase 3. Checkout, payment and delivery for Bangladesh

**3.1 Phone numbers. [tested]**

- **Problem:** The checkout accepts "abcdefg" as a phone number.
- **Do:** Add `lib/domain/phone.ts`. Accept `01XXXXXXXXX`, `+8801…`, `8801…`, spaces, dashes and Bangla digits. Save every number as `01XXXXXXXXX`. Check it against `^01[3-9]\d{8}$` on the browser and on the server. Use the same function for login, tracking, SMS and couriers.
- **Done when:** a test list of 15 good and bad numbers passes.

**3.2 Address and delivery fee. [tested]**

- **Problem:** A Chattogram address with "Inside Dhaka" chosen was accepted at ৳80. `areasJson` is never used. District is a free text box.
- **Do:** Let the shopper pick a district, then an area, from a list with search in English and Bangla. The server alone picks the zone and the fee from that address. Show the fee as soon as the area is chosen. Studio pickup is a separate choice.
- **Data:** Use `https://github.com/nuhil/bangladesh-geocode` (MIT code; the data needs a credit line). Checked on 29 December 2026: 8 divisions, 64 districts and 497 upazilas, all with Bangla names, plus 19 Dhaka city thanas marked North or South. Copy the files you need into the repo. Do not load them from the web.
- **Default rule:** those 19 thanas are Inside Dhaka. Savar, Keraniganj, Dhamrai, Dohar and Nawabganj are Outside Dhaka until the client says otherwise. Names people really type, such as Badda, Bashundhara, Mohakhali and Shyamoli, are not in the data, so add a short name table and let the client check it.
- **Done when:** a test sends a Chattogram address with a Dhaka zone and the server charges the Outside Dhaka fee.

**3.3 Make email optional. [new]**

- **Do:** Allow `orders.customer_email` to be empty (safe migration). Send by SMS when there is no email. SSLCommerz requires `cus_email` [P1], so ask for the email only when that method is chosen.
- **Done when:** a COD order with no email works from checkout to delivery, in the shop and in the admin.

**3.4 Manual bKash and Nagad. [tested]**

- **Problem:** Shoppers now read "Configure your bKash number in Admin -> Settings -> Payments".
- **Do:** Refuse to switch on a method until its number and type are filled in. Show the shopper: the number with a copy button, "Payment" or "Send Money" to match the account type, the exact amount, the reference to use, and 4 short steps. Ask for the TrxID and the last 4 digits of the sending number. Give staff a "Payments to check" list with Approve and Reject, and message the buyer in both cases.
- **Done when:** no shopper page can show setup text, and a browser test covers approve and reject.

**3.5 SSLCommerz (cards, mobile banking). [code]**

- **Problem:** Today it is only a shell. Nothing starts a payment session, and the webhook expects a signed JSON body that SSLCommerz never sends.
- **Do:** Follow the official flow [P1]:
  1. From the server, `POST` to the session API with the total, a unique `tran_id` for each try, the return URLs and the `ipn_url`.
  2. Save the `sessionkey` and send the shopper to `GatewayPageURL`.
  3. Receive the IPN as a form `POST` on your own route. Then call the Order Validation API with its `val_id`. Trust only that answer.
  4. Mark as paid only if all are true: the status is `VALID` or `VALIDATED`, the `tran_id` is yours and still open, the amount and the currency match the order, and `risk_level` is 0. If `risk_level` is 1, hold the order for a person to check.
  5. The shopper may come back with a `POST` from another site, so the login cookie may be missing. Answer with a redirect to the private order page (3.9).
  6. If money arrives for a cancelled order, do not re-open it. Show staff "Refund needed".
  7. Handle the same IPN arriving twice.
- Remove the old custom webhook once this works. The docs page gives only the sandbox address for validation and refunds, and says your server's public IP must be registered for live refunds. Get the live details from SSLCommerz.
- **Done when:** paid, failed, cancelled, wrong amount, repeated IPN and late payment all pass in the sandbox. Keep the method off until the owner says yes.

**3.6 Automatic bKash (optional, only with merchant keys). [new]**

- **Do:** Use the official steps [P2]: get a token, create the payment, send the shopper to bKash, execute, then query. If execute times out, query before you decide. Until this exists, remove the bKash and Nagad "ready" labels in the admin, because nothing uses those keys.
- **Done when:** paid, cancelled and timed-out payments all pass in the bKash sandbox.

**3.7 Lower the risk of refused COD parcels. [new]**

- **Do:** A new COD order starts as "Waiting" (`on_hold`). Today it goes straight to `processing`. Staff confirm by phone with one tap, or the shopper confirms with an SMS code (setting: all orders, first orders only, or above an amount). Show staff the history of that phone number: delivered, refused, cancelled. Let staff block a number with a reason. Limit open COD orders per number. An advance for outside Dhaka is a setting, off by default.
- **Done when:** an unconfirmed order cannot be packed, and a blocked number gets a polite message with the support phone.

**3.8 Couriers. [code]**

- **Steadfast:** the booking call exists but was never tested with a real account. Add status checks. Its own package lists `/status_by_invoice/{invoice}` and a webhook with a bearer token [P3].
- **RedX:** the call sends only the area name and a fixed weight of 500. Check the merchant docs. Public code also sends an area ID.
- **Pathao:** live booking is not built. It needs a token, a store ID and its own city, zone and area IDs.
- **Do:** Build the one the client uses first. Match each courier status to ours. Set the delivery date from the courier's "delivered" event. Mark COD as paid only when the courier has paid the shop or staff confirm it. Take the request format from the client's merchant docs, not from memory.
- **Done when:** with the client's yes, one real parcel was booked, tracked and delivered.

**3.9 A real confirmation page. [tested]**

- **Problem:** After an order the address stays `/checkout`. Refresh the page and it says "Your bag is empty".
- **Do:** Send the buyer to `/orders/[orderNumber]?key=…` with a long random key. Save only a hash of the key. Show items, total, address, payment steps, what happens next and how to get help. Use the same link in SMS and email. Keep the page out of search results, set `Referrer-Policy: no-referrer` on it, and never send the key to a tracking tool.
- **Done when:** the page survives a refresh and opens on another phone, a wrong key returns 404, and a guest can ask for a return or exchange from it.

**3.10 Order messages. [new]**

- **Do:** Add SMS templates for: order placed, confirmed, payment approved, payment rejected, shipped, delivered, cancelled, refunded. Copy 6 has drafts. Keep the matching emails. Retry a failed message up to 3 times automatically. Write an adapter for the client's SMS provider. An SMS holds 160 plain English characters or 70 Bangla ones, so warn staff when a template is longer.
- **Done when:** each step of an order writes exactly one message to the log, with the right name, amount and link.

---

### Phase 4. The pages shoppers see

Section 7 has the full layout for each page (Layout 1 to 9). The tasks here list what is broken and the order of work.

**4A. Header, footer and home**

- **4A.1 Dead menu links. [tested]** On every page except home, the categories in the phone menu and in the search box do nothing. `handleCategoryClick` in `components/site-header.tsx` calls `onCategoryChange`, but `components/store-shell.tsx` never passes it. Make them real links to the category pages. Add a simple `/shop/[category]` page in the same step, and let 4B fill it in. **Done when:** a phone test opens `/pages/faq`, taps the menu, taps Hoodies, and lands on `/shop/hoodies`.
- **4A.2 Staff words on shopper pages. [tested]** Replace every line in the table in Copy 2. Remove the public "Store Admin" and "Rail Hero" links from both footers.
- **4A.3** Build the header and footer from Layout 1.
- **4A.4** Build the home page from Layout 2. **Done when:** the HTML from the server has one H1, links to all categories and products, and real text. Today it has none of these.

**4B. Category pages**

- **4B.1 [new]** Build `/shop/[category]` and improve `/shop` from Layout 3. Today a category is only `?category=…` with the heading "Full Catalog", and the filter chips are buttons. **Done when:** each category has its own H1, intro, title and product links in the server HTML, and page 2 opens from a real link.

**4C. Product page**

- **4C.1 [tested]** On a 390×844 phone, "Add to Bag" starts 1,238 px down, below the first screen. The page has no size chart, delivery info, return info, quantity, "Buy now", breadcrumbs or help link. Rebuild it from Layout 4.
- **Done when:** on that phone the price, the sizes and a buy button can be used without a long scroll, and every block with a missing fact is hidden.

**4D. Bag, checkout and confirmation**

- **4D.1 [tested]** The checkout is 2,769 px tall on a phone, asks for an email, has a ticked terms box, and does not offer the saved addresses of signed-in buyers. Rebuild it from Layouts 5 and 6, on top of the rules from Phases 2 and 3.
- **Done when:** a phone test goes from product page to placed COD order through only two more screens (bag, checkout), with no console errors.

**4E. Account, tracking, info pages and error pages**

- **4E.1 [new]** Build Layouts 7 to 9. Add `app/not-found.tsx`, `app/error.tsx` and loading states. None of them exist now. **Done when:** a guest can track, cancel and exchange an order with no help from staff.

---

### Phase 5. Technical SEO

**5.1 Real 404 pages and redirects. [tested]**

- **Problem:** `/products/does-not-exist` and `/pages/nope` return status 200. Nothing redirects when a slug changes.
- **Do:** Add `proxy.ts`. Appendix A has a version tested on this repo. It should return a true 404 for unknown products, categories and pages, send `/shop?category=hoodies` to `/shop/hoodies` with a 308, and read a new `redirects` table. When staff change a slug, add a redirect automatically. Products that are sold out keep their page.
- **Done when:** a test checks the status codes, not only the text.

**5.2 Titles, descriptions, canonicals and social previews. [tested]**

- **Problem:** `/shop`, `/checkout`, `/orders/track` and `/account` all use the home page's title and description. No page has a canonical tag. Only product pages have social preview tags.
- **Do:** Set `metadataBase` and a title template in `app/layout.tsx`. Give every page its own values from SEO 2. Add a canonical, Open Graph tags and a preview image to every page that should rank.
- **Done when:** a test opens every URL in the sitemap and finds a unique title, a unique description, one H1 and a correct canonical.

**5.3 Index rules.** Follow the table in SEO 3. **Done when:** a test checks every row.

**5.4 Sitemap and robots. [tested]** Add category pages and `lastModified` from `updatedAt`. Remove `/orders/track`. List only pages that return 200, may be indexed and are their own canonical. **Done when:** a test opens every address in the sitemap and checks these three points.

**5.5 Structured data.** Follow SEO 4. **Done when:** a test reads the data on each page type and compares price, stock and name with the page text.

**5.6 Clock error on product pages. [tested]**

- **Problem:** Product pages log ``Next.js encountered the unstable value `new Date()` while prerendering``. It comes from `hydrateProducts()` in `lib/domain/catalog-service.ts`.
- **Do:** Read the catalog through a cached function with a tag, and clear the tag after each admin save (Appendix A). On a test copy this removed the error, and a price edit showed on the very next page load. Clear the tag after every change to products, categories, stock, reviews, settings and pages. Checkout must always read live prices and stock.
- **Done when:** opening every product page leaves no such error in the server log.

**5.7 Every page carries the whole catalog. [tested]**

- **Problem:** The page HTML grows with every product you add:

  | Page | With 6 products | With 206 products |
  |---|---|---|
  | `/` | 118 KB | 537 KB |
  | `/shop` | 48 KB | 638 KB |
  | `/orders/track` | 41 KB | 459 KB |
  | `/pages/faq` | 43 KB | 461 KB |
  | Product page | 60 KB | 478 KB |

- **Do:** Send each page only what it shows. The header needs category names and counts, not products. Search should call `/api/products?q=…` as the shopper types and return at most 8 small results. `hydrateProducts()` loads all photos and variants even for one product, so filter by product ID. Send the rail only the products marked `showOnRail`, 12 at most.
- **Done when:** with 200 extra test products, `/pages/faq` and a product page stay within 10% of their size with 6.

---

### Phase 6. Photos, words and content

**6.1 Fix the photos before launch. [seen in the files]**

| File | Problem |
|---|---|
| `public/lookbook/bredrin-hoodie-side.jpeg` | A red pen circle is drawn around another brand's logo ("SPARK") on the model's shorts. It is live on the product page. |
| `public/lookbook/adrenaline-duo-hanger.jpeg` | "Meta AI" watermark at the bottom right |
| `public/lookbook/chocolate-hoodie-side.jpeg` | "Meta AI" watermark at the bottom right |
| `public/garments/white-full-sleeve/front.webp` and `back.webp` | Rough, dotted edges |
| `public/garments/blue-pullover-sweater/side.webp`, `public/garments/yellow-pullover-sweater/side.webp` | The cuff words do not match the real photos |

- **Do:** Take the three lookbook photos out of `lib/catalog.ts` and the saved products now. Ask the client for clean ones. Ask the client to compare all 18 hanger pictures with the real clothes, because a wrong picture leads to returns. Never edit a photo so that it shows something the real item does not have. Before you send a product feed, read Google's current rules on watermarks and AI-made pictures.
- **Photo list for the client**, per product: front, back and side on a model; a close-up of the print, stitching and fabric; one flat photo; one 10–20 second video. The Chocolate Hoodie has no full front photo on a model, and each sweater has only one photo of its own.

**6.2 Shopper text.** Rewrite it in plain English with Copy 1 and Copy 2.

**6.3 Product text:** Copy 3. **6.4 Category text:** Copy 4. **6.5 Questions and answers:** Copy 5.

**6.6 Info pages.** Rewrite About, Shipping & Returns, FAQ, Contact, Privacy and Terms from Layout 8. The text there now has made-up contact details and technical words.

**6.7 Blog. [new]** Add `/blog` and `/blog/[slug]`, managed in the admin. The page editor supports only headings, bold, code, bullet lists and links inside the site. Add numbered lists, tables, pictures with alt text, and outside links, in a safe way (no raw HTML). Start with the list in Copy 8. Write a short brief for each post and keep a simple calendar. [A5]

**6.8 Keywords.** Check the ideas in SEO 6 with a real keyword tool before you write final titles.

---

### Phase 7. Admin work the staff need every day

- **7.1 Orders from phone, WhatsApp and Messenger. [code]** `POST /api/admin/orders` exists but has no screen. Build one: find products, pick sizes, type the phone first, use the same address picker, save the order's source.
- **7.2 Categories. [tested]** There is no screen, and edit and delete return 405. Add create, edit, reorder, hide, photo, intro, FAQ and SEO text.
- **7.3 Product editor. [code]** Add what is missing: variant colour, price, low-stock level and back-order; a "Featured" switch for the home page; photo alt text (it is now filled with the product name) and photo order; fabric, care and fit; size chart; preview before publish; copy a product. The SEO title and description boxes exist, so add a live character count and a Google preview to them.
- **7.4 Coupons. [code]** Staff can add, switch off and delete a coupon. Add edit, a start date, and limits by category or product. The API already supports these.
- **7.5 Staff. [code]** Staff can be added and suspended, but their role cannot be changed on the screen. The API can do it. Add it, with the rules from 1.3.
- **7.6 Order list. [code]** Search and a status filter exist, but every order loads at once. Add paging, filters by date, payment and district, and changes to many orders at once.
- **7.7 Links and Back button. [code]** Keep the open tab and order in the URL, so refresh, Back and shared links work.
- **7.8 CSV import. [code]** Today it is paste-only and publishes new products with no photo. Add file upload, a preview, errors per row, and import as draft.
- **7.9 Print.** Check that the invoice prints as one clean page. Add a packing slip and a parcel label with the COD amount.
- **7.10 Retries. [code]** Staff must press Retry by hand today. Failed messages and webhooks should try again automatically, up to 3 times.
- **7.11 "Today" page. [new]** Show what needs work now: orders to confirm, payments to check, orders to pack, parcels stuck for 3 or more days, returns waiting, sizes running low.
- **7.12** Rewrite `docs/ADMIN_GUIDE.md` in plain English with pictures. A new staff member should be able to handle an order from it alone.

---

### Phase 8. Tracking and marketing

**8.1 Visitor tracking. [new]** Load GA4 and Meta Pixel only when their IDs are set, and never in the admin. Read `guides/third-party-libraries.md`. Send these events: `view_item_list`, `select_item`, `view_item`, `search`, `add_to_cart`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `refund`. Use the variant SKU as the item ID everywhere. `purchase` must fire once per order, even after a refresh. Never send a name, phone, email or address, and remove the order `key` from page addresses first.

**8.2 Count real sales. [new]** Many COD orders are cancelled or refused, so `purchase` alone makes ads look better than they are. Also save `order_confirmed` and `order_delivered` on the server, with the ad source of the first and last visit.

**8.3 Product feeds. [new]** Make one feed for Google Merchant Center and one for the Meta catalog from the same data as the product page. Title, price, stock and sizes must always match the page. [S1] First check that the client's account and country are supported.

**8.4 Left-behind bags. [new]** Only for shoppers who gave a phone or email and said yes to reminders. Send at 1 hour, 24 hours and 72 hours. Stop when they order or opt out. HubSpot's kit has email drafts to learn from. [H7] Off by default.

**8.5 Reviews. [new]** Seven days after delivery, send a private link to write a review. Only these get "Verified buyer". Allow photos. Publish fair bad reviews too.

**8.6 Sign-up list. [code]** `newsletterOptIn` exists in the users table, but nothing uses it. Add a sign-up box with a clear yes, for guests too, and an opt-out link in every message.

**8.7 Monthly report. [new]** One admin page: visits, add-to-bag rate, checkout rate, confirmed rate, delivered rate, return rate, best products, visits from Google. Use the keyword, content, link and tracking parts of the SEO plan template. [A7]

**8.8 Growth plan for the client. [new]** Write `docs/GROWTH_PLAN.md`, one or two pages: who buys, products and prices, marketing, costs and legal, goals for the first year. [H4] Add ways to be named on other sites, such as useful videos, reviews, and pages that list local streetwear brands. [S4] Leave numbers blank for the client to fill in.

**8.9 Tests after launch. [new]** After 4 weeks of real visits, change one thing at a time (first photo, button text, delivery box) and keep what sells more. [S3]

---

### Phase 9. Speed, easy access, hosting and launch

**9.1 Pictures. [tested]** Every picture is a raw `<img>` with no lazy loading and no size. Use `next/image` with correct `sizes`, width, height and alt text. Use `preload` for the first product photo only. On a test copy, a 164 KB lookbook photo became 45 KB at 640 px wide.

**9.2 Speed goals** on a mid-range Android phone with a slow connection: largest content shows within 2.5 seconds, a tap reacts within 0.2 seconds, layout shift under 0.1. Load the rail code only on the home page. HubSpot's guide aims for about 2 seconds. [H2] Put the scores for home, category, product and checkout in the report.

**9.3 Easy access.** Meet WCAG 2.2 AA: everything works with a keyboard, focus is easy to see, text contrast is at least 4.5:1, every field has a label, errors are read out, buttons are at least 44×44 px, and motion stops when the phone asks for less motion. Add an automatic check with axe to the browser tests.

**9.4 Hosting. [new]** Follow D1. Write a deploy script and update `docs/RUNBOOK.md`:

- One small server, one Node process, Caddy or Nginx in front with HTTPS.
- Keep `DATABASE_PATH` and `UPLOAD_DIR` outside the release folder.
- Set the real domain in `NEXT_PUBLIC_SITE_URL` before `npm run build`.
- Order of a deploy: back up, build in a new folder, stop, migrate, start, health check. If it fails, go back to the old folder and the backup.
- A test site with a password and `noindex`.
- Add `/api/health`, which checks the database and free disk space.

**9.5 Backups. [new]** `npm run db:backup` saves only on the same disk. Every night, copy the database and the uploads to another place. Keep 7 daily and 4 weekly copies. Do one full restore and write down the steps and the time it took.

**9.6 Watch the live site. [new]** Add an uptime check, an error log without personal data, a disk space warning, and a daily job list: clear old holds, cancel unpaid orders, retry messages, delete old guest carts.

**9.7 Test run.** Place 10 test orders that cover every payment method, a discount, a cancel, a refund, an exchange and an outside-Dhaka address. Compare every total by hand. HubSpot also advises a full test purchase before launch. [H3]

---

## 7. Page layouts

Build for the phone first, then widen for desktop. Prices, fees, limits and days always come from the database, never typed into a page. Hide any block whose fact is missing.

### Layout 1. Header and footer

- **Phone header:** menu button, logo in the middle, search, bag with count. **Desktop:** keep the layout of today.
- **Menu:** Shop all, each category with its count, Track order, Size guide, Help.
- **Thin top bar:** for example `Dhaka ৳80 · Outside Dhaka ৳150 · Cash on delivery`, built from the saved zones. Unclear delivery cost is a common complaint of online shoppers in Bangladesh, so show it early. [N1]
- **Footer, 4 groups:** Shop (categories), Help (track order, delivery and returns, size guide, FAQ, contact), About (story, privacy, terms), Contact (phone, WhatsApp, email, hours, address, social links). Show payment logos only for methods that are on. [H5]
- **WhatsApp help button** on product, bag, checkout and confirmation pages, with the product name and link already in the message.

### Layout 2. Home

1. One H1: `Streetwear hoodies, full sleeves and knitwear from Dhaka`. Keep the current tagline as the small line. Then the rail, as it is now.
2. Trust line: cash on delivery, delivery fee and days, exchange days.
3. Featured products, 4 to 6 cards. The `featured` field exists in the database but no page uses it.
4. Three category tiles with model photos.
5. Short brand story with a link to About.
6. Photo strip. Each photo links to its product.
7. Real reviews, only when 3 or more are approved.
8. Four common questions, then the sign-up box.

### Layout 3. Category page and `/shop` [A4]

1. Breadcrumbs, then the H1 (`Hoodies`), then an intro of 30–60 words (Copy 4).
2. Number of items, sort, and filters for size, price, "in stock" and colour. All but colour exist today. On a phone, filters open from the bottom.
3. Cards, 2 per row on a phone and 3 or 4 on desktop: front photo, second photo on hover, name, price, sale price, sizes in stock, "Sold out" label.
4. 24 products a page, with real links to page 2, 3 and so on.
5. Below the products: 100–200 words of buying help, 3 to 5 FAQs, links to the other categories and the size guide.

If a filter finds nothing, say so and show a "Clear filters" button.

### Layout 4. Product page [A3] [S2]

Phone order:

1. Breadcrumbs: Home / Hoodies / Chocolate Hoodie
2. Photos: swipe, thumbnails, zoom. The first photo takes no more than 60% of the screen height. Mix hanger and model photos.
3. Name as H1, then rating if there are real reviews, then the price.
4. Colour buttons that link to the matching product (black and off-white full sleeve, blue and yellow sweater).
5. Sizes with stock state, none chosen (D7), and a "Size guide" link that opens the chart. Until a size is picked the button says "Choose a size".
6. Quantity, **Add to bag**, **Buy now** (goes straight to checkout).
7. Delivery box: fee and days for Dhaka and outside, free-delivery limit, cash on delivery, exchange days.
8. "Ask on WhatsApp".
9. Why buy it (1–2 lines), then 3 to 5 short points.
10. Open-and-close sections: Fabric and care, Size and fit, Delivery and returns, Questions.
11. Reviews and the review form.
12. "Goes well with", 3 or 4 products that are in stock.
13. A bar at the bottom of the phone screen with price and button, shown when the main button is off screen.

Also:

- Today shoppers see the SKU and the exact stock ("15 in stock"). Show "In stock" instead. Show "Only 2 left" only when it is true and at or below the low-stock level.
- If a size is sold out, offer "Tell me when it is back" (phone or email, with a clear yes).
- If the whole product is sold out, keep the page and show similar items.

### Layout 5. Bag (drawer and `/cart`)

Photo, name, size, quantity, remove, change size. Subtotal, then "Delivery from ৳80", then how much more is needed for free delivery. One or two add-on ideas. One clear "Checkout" button. The bag must be the same after a refresh and after login.

### Layout 6. Checkout, one page [H5]

1. **Contact:** name, phone. Email is optional.
2. **Address:** district, area, house and road, note for the rider. Signed-in buyers can pick a saved address. The addresses exist, but the checkout never offers them today.
3. **Delivery:** the fee and the day range, already worked out from the address. Studio pickup as the other choice.
4. **Payment:** only methods that are ready. Short steps for each.
5. **Summary, always in reach on a phone:** items with photo and size, delivery, discount, total. Coupon and gift card sit behind "Have a code?".
6. A line with links: "By placing this order you agree to our Terms and Returns policy." No ticked box. Save the time of agreement.
7. Button: `Place order · ৳1,780`

Rules: guest first, no forced account. Show each error beside its field and move to the first one. Keep what was typed after a refresh. Use the right phone keyboard and autofill for each field. One tap makes one order, even on a slow connection. After the order, offer to make an account with one tap.

### Layout 7. Confirmation, tracking, account

- **Confirmation (3.9):** thank you, order number, items, total, address, how to pay or what to keep ready, what happens next, help, link to track.
- **Tracking:** order number and phone. Show a simple line: Received → Confirmed → Packed → On the way → Delivered, with dates and the courier link.
- **Account:** orders, order again, cancel before it is packed, return or exchange, addresses, wishlist, points, details.

### Layout 8. Info pages [H1]

| Page | It must answer |
|---|---|
| About | Who we are, where we are, what makes the clothes different, real photos. No claim the client cannot prove. |
| Shipping & Returns | Fee and days for each zone, order cut-off time, how to exchange a size step by step, who pays the delivery, what cannot be returned, how and when refunds are paid |
| Size guide (new, `/size-guide`) | A chart for each product in inches and cm, how to measure, advice such as "between two sizes, go up" only if the client agrees |
| FAQ | The list in Copy 5, grouped, with a direct answer first |
| Contact | Phone, WhatsApp, email, hours, address, map link, how fast we reply |
| Privacy Policy, Terms | Plain words. The client or their lawyer must approve the final text |

The client should check these pages against Bangladesh's Digital Commerce Operation Guidelines 2021. News reports of those rules say that prepaid orders are delivered within 5 days in the same city and 10 days elsewhere, that the parcel goes to the courier within 48 hours of payment, and that a prepaid order that cannot be delivered is refunded within 10 days by the same payment method. [L1] [L2] Do not write legal claims yourself.

### Layout 9. Error and empty pages

- **404:** plain message, search box, category links, 4 featured products.
- **Error:** say sorry, "Try again", help link, short error ID.
- **Empty bag, empty search, no orders:** each says what to do next.

---

## 8. SEO details

### SEO 1. URLs

Short, lower case, words with hyphens, no dates, no IDs. No product URL holds a category name. Every page is 3 clicks or fewer from home. [A1] [S4]

### SEO 2. Titles and descriptions

Starting drafts. All titles are under 60 characters. Fill `{price}` and `{minPrice}` from the database. Staff can change every one in the admin. Check the wording with a keyword tool (SEO 6) before launch.

| Page | Title | Description |
|---|---|---|
| `/` | DRIP 4 \| Streetwear Hoodies & Full Sleeves in Bangladesh | Shop DRIP 4 hoodies, full sleeves and knit sweaters from Dhaka. Cash on delivery, with home delivery across Bangladesh. |
| `/shop` | Shop All Streetwear in Bangladesh \| DRIP 4 | See every DRIP 4 piece: hoodies, full sleeves and knit sweaters. Prices from {minPrice}. Cash on delivery across Bangladesh. |
| `/shop/full-sleeves` | Full Sleeve T-Shirts in Bangladesh \| DRIP 4 | Boxy full sleeve tees with Adrenaline script down both sleeves, in black and off-white. From {minPrice}, cash on delivery. |
| `/shop/hoodies` | Streetwear Hoodies in Bangladesh \| DRIP 4 | Streetwear hoodies with bold prints and stitched details, sizes S to XL. From {minPrice}, with cash on delivery in Bangladesh. |
| `/shop/knitwear` | Chunky Knit Sweaters in Bangladesh \| DRIP 4 | Chunky ribbed pullover sweaters in cobalt blue and butter yellow, sizes S to XL. From {minPrice}, with cash on delivery. |
| `black-full-sleeve` | Black Full Sleeve T-Shirt, Adrenaline Print \| DRIP 4 | Boxy black full sleeve with white Adrenaline script down both sleeves. {price}, sizes S to XL, cash on delivery in Bangladesh. |
| `white-full-sleeve` | Off-White Full Sleeve T-Shirt, Adrenaline \| DRIP 4 | Boxy off-white full sleeve with black Adrenaline script down both sleeves. {price}, sizes S to XL, with cash on delivery. |
| `chocolate-hoodie` | Chocolate Brown Hoodie with Stitched 4 \| DRIP 4 | Heavyweight chocolate fleece hoodie with raw hem, wide cuffs and a stitched 4 on the back. {price}, S to XL, cash on delivery. |
| `bredrin-black-hoodie` | Bredrin Black Hoodie with Red Panels \| DRIP 4 | Black pullover hoodie with red shoulder panels, a front pocket and a Bredrin chest print. {price}, S to XL, cash on delivery. |
| `blue-pullover-sweater` | Blue Chunky Knit Pullover Sweater \| DRIP 4 | Cobalt blue chunky ribbed pullover with raglan sleeves and red cuff embroidery. {price}, sizes S to XL, cash on delivery. |
| `yellow-pullover-sweater` | Yellow Chunky Knit Pullover Sweater \| DRIP 4 | Butter yellow chunky ribbed pullover with raglan sleeves and red cuff embroidery. {price}, sizes S to XL, cash on delivery. |
| `/size-guide` | Size Guide for Hoodies, Tees & Sweaters \| DRIP 4 | Find your DRIP 4 size. Measure a hoodie or tee you already own and compare it with our S, M, L and XL charts. |
| `/pages/shipping-returns` | Delivery, Exchange & Returns \| DRIP 4 | Delivery fees and times for Dhaka and all of Bangladesh, plus how to exchange a size or return a DRIP 4 item step by step. |
| `/pages/faq` | Questions & Answers \| DRIP 4 | Quick answers about DRIP 4 sizes, cash on delivery, bKash and Nagad payment, delivery time, exchanges and order tracking. |

For new products with no text of their own, use this pattern:

- **Title:** `{Name} | DRIP 4`
- **Description:** `{first sentence of the short description} {price}, sizes {sizes}, cash on delivery.`

### SEO 3. What Google may index

| Page | Index | Canonical | robots.txt |
|---|---|---|---|
| Home, shop, categories, products, info pages, blog | Yes | Itself | Allow |
| Page 2, 3 and so on of a category | Yes | Itself | Allow |
| Filtered or sorted lists | No. The canonical does this, so add no `noindex` | The clean category page | Allow |
| `/cart`, `/checkout`, `/account`, `/orders/*` | No (`noindex`) | None | Allow, so Google can read the `noindex` |
| `/admin`, `/api/` | No | None | Block |

Today `robots.ts` blocks `/account` and `/checkout`. A blocked page cannot show its `noindex` to Google, so use one method per page. Give a filter its own page only when real people search for it, for example "black hoodie". [A1] [S4]

### SEO 4. Structured data

| Page | Types | Notes |
|---|---|---|
| Home | `OnlineStore`, `WebSite` | Name, logo, contact, social links, return policy, delivery fees [G3] [G4] |
| Category | `CollectionPage`, `ItemList`, `BreadcrumbList` | No product rating here [A4] |
| Product | `ProductGroup` with one `Product` per size, `BreadcrumbList` | SKU, size, colour, price in BDT, stock, condition, delivery, returns [G1] [G2]. Let `?size=M` open the page with that size chosen, and keep the canonical clean. |
| Blog post | `Article`, `BreadcrumbList` | Author and dates |

Rules: the data must match what the shopper sees. Add a rating only from real approved reviews that are on the page. Leave out any field you do not know. Test with Google's Rich Results Test and paste the result in the report.

### SEO 5. On every page

- One H1, then H2 and H3 in order. Real text in the server HTML, not only after JavaScript runs.
- Real `<a href>` links for every category, product and page number. No page without a link to it.
- File names with words (`chocolate-hoodie-back.webp`) and alt text that says what is in the photo. No keyword lists.
- Links between product, category, size guide and matching blog posts.

### SEO 6. Keyword ideas

These are ideas, not facts. No search numbers were checked. Test each one in Semrush, Ahrefs or Google Keyword Planner for Bangladesh, in English and Bangla, and give each phrase to only one page. [A2]

| Page | English ideas | Bangla ideas |
|---|---|---|
| Home | streetwear bangladesh, streetwear brand bd |  |
| Full sleeves | full sleeve t shirt price in bangladesh, full sleeve t shirt bd | ফুল হাতা টি শার্ট |
| Hoodies | hoodie price in bangladesh, hoodie bd | হুডি, হুডির দাম |
| Knitwear | sweater price in bangladesh, winter sweater bd | সোয়েটার, শীতের সোয়েটার |
| Products | the colour, the item and the design, such as "chocolate brown hoodie" |  |

### SEO 7. AI search [S4]

Answer the question in the first sentence under each heading. Use short lists and tables for sizes, delivery and care. Keep the brand name, prices and facts the same on the site, Facebook, Instagram and Google.

---

## 9. Words and templates

### Copy 1. Voice

Short, warm and honest. Use words a 16-year-old in Bangladesh knows. One idea per sentence. Say "bag", "delivery", "exchange". No tech words. No hype such as "best in the world".

### Copy 2. Replace these lines

| Shopper sees now | Where | Use this |
|---|---|---|
| Authoritative server pricing | `components/checkout-client.tsx` | Secure checkout |
| Authoritative checkout quote updated. | `components/checkout-client.tsx` | Total updated. |
| Your order has been recorded with authoritative pricing and reserved inventory. | `components/checkout-client.tsx` | We got your order. We will call you soon to confirm it. |
| Delivery zone, coupons, and tax calculated authoritatively at checkout. | `components/site-header.tsx` | Delivery and discounts are added at checkout. |
| Full Catalog / Every live piece currently published in the DRIP 4 store, synced directly with real inventory. | `components/shop-client.tsx` | The category name and its intro |
| Rail Hero, Store Admin | `components/store-shell.tsx` | Home for the first one. Remove the second one from both footers. |
| Reset token | `components/account-client.tsx` | New password |
| Authenticator App MFA (TOTP), RFC 6238 6-digit codes | `components/account-client.tsx` | Extra login step. Use a 6-digit code from an app on your phone. |
| …dispatched (check Admin -> Notifications in local dev mode). | `app/api/auth/forgot-password/route.ts` | If we find an account for that email, we will send a link to reset the password. |
| Configure your bKash number in Admin -> Settings -> Payments | `db/seed.ts` and saved payment methods | Hide the method until it has a real number |

Also rewrite the Privacy and Terms pages in `db/seed.ts`. They now say things like "salted scrypt cryptographic hashing" and "deducted atomically".

### Copy 3. Product text [H6]

```text
Name:       {Name}
Why buy:    1–2 lines. What is it, and why will I like it?
Points:     3–5 short points. Feature first, then what it does for me.
Fit:        How it fits, and which size to pick.
Details:    Fabric, GSM, care, country of make. Client facts only.
Delivery:   From the database.
```

Example with facts already in the repo. Leave out the details the client has not confirmed.

> **Chocolate Hoodie · 4**
> A heavy chocolate fleece hoodie with a big 4 stitched on the back in the same colour.
>
> - Heavyweight fleece with a structured shape
> - Raw, rolled hem and wide cuffs
> - Tone-on-tone 4 stitched on the back
> - Sizes S to XL
>
> **Fit:** relaxed and boxy. Take your usual size, or one size down for a closer fit.

Write each product by hand. If AI helps, a person must check every fact. [H3]

### Copy 4. Category intros (drafts)

- **Hoodies:** Streetwear hoodies from Dhaka, made to be noticed. Pick the heavyweight chocolate fleece hoodie with a 4 stitched on the back, or the black Bredrin hoodie with red shoulder panels and a front pocket. Sizes S to XL. Order today and pay cash on delivery.
- **Full Sleeves:** Boxy full sleeve tees with one strong idea: the word Adrenaline in flowing script down both arms. Choose black with white print or off-white with black print. Wear one alone or layer it under a hoodie. Sizes S to XL, with cash on delivery.
- **Knitwear:** Chunky ribbed pullovers for cool Dhaka evenings. Each sweater has raglan sleeves, a round neck and a small red embroidery above the left cuff. Pick cobalt blue or butter yellow. Sizes S to XL, delivered across Bangladesh with cash on delivery.

### Copy 5. Questions to answer

- **Product:** Which size should I take? Is it thick or thin? Will it shrink? How do I wash it? Is the photo the real colour?
- **Delivery:** What does it cost? How long does it take in Dhaka and outside? Can I open the parcel before I pay?
- **Payment:** Can I pay cash? How do I pay with bKash or Nagad? What if I typed the wrong TrxID?
- **After the order:** How do I track, change or cancel it? How do I exchange a size? When do I get my money back?

Take answers from the database or the client. If an answer is unknown, leave the question out.

### Copy 6. SMS drafts

Write "Tk", not "৳". One special sign cuts the limit from 160 to 70 characters.

```text
Placed:    DRIP 4: We got your order {order}. Total Tk {total}. We will call you to confirm. Details: {link}
Confirmed: DRIP 4: Order {order} is confirmed. We are packing it now. Delivery: {days}. Track: {link}
Paid:      DRIP 4: We received your payment of Tk {total} for order {order}. Thank you. Track: {link}
Not paid:  DRIP 4: We could not match your payment for order {order}. Please check your TrxID or call {phone}.
Shipped:   DRIP 4: Order {order} is on its way with {courier}. Tracking: {tracking}. Keep Tk {cod} ready. {link}
Delivered: DRIP 4: Order {order} was delivered. Wrong size? Ask for an exchange within {days} days: {link}
Cancelled: DRIP 4: Order {order} was cancelled. Questions? Call {phone}.
Refunded:  DRIP 4: We sent your refund of Tk {total} for order {order}. It can take up to {days} to arrive.
```

In "Shipped", leave out "Keep Tk … ready" when nothing is due. Use a short link.

### Copy 7. Bag reminders (off by default)

1. **1 hour:** "You left something in your bag." Photo, size, link back to the same bag.
2. **24 hours:** answer one worry: size help, delivery fee or cash on delivery.
3. **72 hours:** last reminder. Mention low stock only if it is true. Give no discount unless the client says yes.

### Copy 8. First blog posts [S4]

1. How to find your hoodie size with a tape measure
2. Oversized, boxy or regular: which fit is for you?
3. What GSM means, and which one suits a Dhaka winter
4. How to wash a printed hoodie so the print lasts
5. Full sleeve or hoodie: what to wear from November to February
6. 5 ways to style a chocolate brown hoodie
7. How cash on delivery works at DRIP 4
8. How we make a drop, from sketch to parcel (needs real photos from the client)

Each post answers one real question, links to one category and two products, and shows a real photo.

---

## 10. Database changes to plan

Make each change in the phase that needs it, not all at once. All new columns must be empty-safe for old rows.

| Table | Change | For |
|---|---|---|
| `users` | Add `must_change_password`, `failed_logins`, `locked_until` | 1.1, 1.7 |
| `rate_limits` (new) | Key, count, reset time | 1.7 |
| `orders` | Allow an empty `customer_email`. Add `access_key_hash`, `confirmed_at`, `delivered_at`, `terms_accepted_at`, `source`, `attribution_json`, `parent_order_id` | 2.4, 3.3, 3.7, 3.9, 7.1, 8.2 |
| `payment_attempts` | Add `tran_id`, `session_key`, `val_id`, `sender_last4`, and one use of each reference per provider | 2.9, 3.4, 3.5 |
| `shipments` | Add `provider`, `mode`, `external_id`, `cod_minor`, and one active parcel per order | 2.8, 3.8 |
| `return_requests` | Allow an empty `customer_email`. Add `customer_phone`, `exchange_variant_id`, `replacement_order_id`, and the status `exchanged` | 2.4 |
| `blocked_phones` (new) | Phone, reason, who, when | 3.7 |
| `categories` | Add `intro`, `body`, `faq_json`, `image_url`, `seo_title`, `seo_description` | 4B, 7.2 |
| `products` | Add `fabric`, `gsm`, `care`, `fit_note`, `made_in`, `model_note`, `faq_json`, `style_group`, `size_chart_id`, `video_url` | 4C, 7.3 |
| `product_variants` | Replace the colour "Standard" with the real one (Black, Off-white, Chocolate, Black and red, Cobalt blue, Butter yellow) | 4C, 8.3 |
| `product_media` | Add `width`, `height` | 1.9, 9.1 |
| `size_charts`, `stock_alerts` (new) | Size table per product. Phone or email waiting for a size | 4C |
| `redirects` (new) | Old path, new path, created at | 5.1 |
| `posts` (new) | Blog posts | 6.7 |
| `carts` | Add `contact_phone`, `contact_email`, `reminder_ok_at`, `reminder_step` | 8.4 |
| `subscribers` (new) | Contact, source, yes given at, stopped at | 8.6 |
| `reviews` | Add `order_item_id`, `photos_json` | 8.5 |
| `job_runs` (new) | Job name, start, end, result | 9.6 |

---

## 11. Tests that must exist at the end

| Area | Unit tests (Vitest) | Browser tests (Playwright, phone and desktop) |
|---|---|---|
| Access | Every role against every admin action. Login limits. Reset links | Wrong login, two-step login, a hidden tab for a limited role |
| Money | Totals with coupon, gift card, points, delivery and sale. Cancel twice. Refund by each method | The stale-total case from 2.5 |
| Stock | Two buyers and one last item. Cancel, re-open, failed payment, return, exchange | Sold-out size cannot be added |
| Address and phone | 15 phone numbers, each zone, wrong zone sent by the browser | Pick a district and an area in English and in Bangla |
| Payment | SSLCommerz: paid, failed, cancelled, wrong amount, repeated IPN, late payment | Manual bKash from order to approval |
| Courier | No keys, unpaid order, double click, no tracking number in the reply | Staff book a parcel, the buyer sees it in tracking |
| SEO | Titles, descriptions, canonicals, structured data, 404 and 308 codes | One H1 per page. Links work with JavaScript off |
| Dates | 01:30 and 23:30 in Dhaka, sale start and end | |
| Page weight | `/pages/faq` and a product page with 200 extra products | |
| Easy access | | axe finds no serious problem on home, category, product, bag, checkout |

---

## 12. Launch checklist

The store may open only when every line is ticked, with proof.

**Safety**

- [ ] The old default login fails. Owner and admin use the two-step login.
- [ ] `AUTH_SECRET` is new, long and only on the server.
- [ ] The whole site runs on HTTPS with the security headers on.
- [ ] Backups run every night to another place, and one restore was done.

**Orders and money**

- [ ] The 10 test orders from 9.7 match by hand, then they are removed from the reports.
- [ ] The owner made one small real payment, and got it refunded, for each prepaid method.
- [ ] SMS and email arrive on a real phone, with the right numbers and links.
- [ ] No test courier mode in production.

**Content**

- [ ] No made-up phone, email, address or hours. Search the site for `1700-000000` and `support@drip4.store`.
- [ ] The three bad photos are gone. The client approved the hanger pictures.
- [ ] Size chart, fabric and care are filled in for every product, or hidden.
- [ ] The client approved the return policy, privacy page and terms.
- [ ] The client can show the right to sell the prints and use the photos.

**SEO**

- [ ] `NEXT_PUBLIC_SITE_URL` was the real domain at build time. No `localhost` in the sitemap, canonicals or structured data.
- [ ] Unknown addresses return 404. Old addresses redirect once.
- [ ] A site check for technical, content and link problems shows no serious error. [A6]
- [ ] The owner added the site to Search Console and sent the sitemap.

**Daily work**

- [ ] Staff placed, confirmed, packed, shipped and refunded an order by following the admin guide alone.
- [ ] The uptime check and error alerts reach a real person.

---

## 13. How to report after each phase

Use this shape. Keep it short.

```text
PHASE X REPORT
1. Done:       task numbers, one line each
2. Proof:      each command and its last lines
3. Pictures:   phone and desktop screenshots of what changed
4. Files:      main files changed, new packages, migrations
5. Not done:   what, and why
6. From client: facts still missing (row numbers from section 3)
7. Decisions:  what I chose and why
8. Risks:      anything that could go wrong
9. Next:       the first thing I will do in the next phase
```

If something failed, say so first. If you could not test something, say "not tested".

---

## 14. Sources

The A, S and H pages and P1 were opened and read in December 2026. P2, P3, G1 to G4, N1, L1 and L2 were read only as search results, so open them before you build on the details.

| Tag | Source | Used for |
|---|---|---|
| A1 | [Ahrefs: ecommerce SEO](https://ahrefs.com/blog/ecommerce-seo/) | URLs, categories, filters |
| A2 | [Ahrefs: Shopify SEO](https://ahrefs.com/blog/shopify-seo/) | Title length, one phrase per page |
| A3 | [Ahrefs: product page SEO](https://ahrefs.com/blog/product-page-seo/) | Parts of a product page |
| A4 | [Ahrefs: category pages](https://ahrefs.com/blog/seo-ecommerce-category-pages/) | Parts of a category page |
| A5 | [Ahrefs: content marketing templates](https://ahrefs.com/blog/content-marketing-templates/) | Blog planning |
| A6 | [Ahrefs: SEO audit template](https://ahrefs.com/blog/seo-audit-template/) | Site check before launch |
| A7 | [Ahrefs: SEO plan template](https://ahrefs.com/blog/seo-plan-template/) | Monthly SEO work |
| S1 | [Semrush: ecommerce SEO](https://www.semrush.com/blog/ecommerce-seo/) | Same facts on the site and in feeds |
| S2 | [Semrush: product page](https://www.semrush.com/blog/product-page/) | Button, delivery info, phone bar |
| S3 | [Semrush: ecommerce optimization](https://www.semrush.com/blog/ecommerce-website-optimization/) | Tests after launch |
| S4 | [Semrush: ecommerce SEO checklist](https://docs.google.com/document/d/1pVDCsrLMIzCCS3UlsdCdbptNEEoHGmvZ9eqrvq3zB4w/edit?usp=sharing) | Structure, content plan, AI search |
| H1 | [HubSpot: start an online store](https://blog.hubspot.com/website/how-to-start-online-store) | Pages a store needs |
| H2 | [HubSpot: ecommerce development](https://blog.hubspot.com/website/ecommerce-website-development) | Speed and testing |
| H3 | [HubSpot: build an ecommerce website](https://blog.hubspot.com/website/build-ecommerce-website) | Product facts, test order |
| H4 | [HubSpot: ecommerce business plan](https://blog.hubspot.com/marketing/ecommerce-business-plan) | Growth plan for the client |
| H5 | [HubSpot: payments checklist](https://blog.hubspot.com/marketing/website-payments-checklist) | Checkout |
| H6 | [HubSpot: copywriting templates](https://blog.hubspot.com/marketing/copywriting-templates) | Product text |
| H7 | [HubSpot: ecommerce planning kit](https://offers.hubspot.com/ecommerce-planning-kit) | Bag reminders |
| P1 | [SSLCommerz API v4](https://developer.sslcommerz.com/doc/v4/) | Card and mobile payment |
| P2 | [bKash checkout](https://developer.bka.sh/docs/checkout-url-process-overview) | Automatic bKash |
| P3 | [Steadfast package page](https://packagist.org/packages/steadfast-courier/steadfast-laravel-package) | Courier status calls |
| G1 | [Google: merchant listing data](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing) | Product data |
| G2 | [Google: product variants](https://developers.google.com/search/docs/appearance/structured-data/product-variants) | Sizes in product data |
| G3 | [Google: return policy](https://developers.google.com/search/docs/appearance/structured-data/return-policy) | Store data |
| G4 | [Google: organization](https://developers.google.com/search/docs/appearance/structured-data/organization) | Store data |
| N1 | [Dhaka Tribune, 5 May 2026](https://www.dhakatribune.com/bangladesh/409462/the-price-puzzle-in-bangladesh%E2%80%99s-booming-online) | Complaints about delivery cost |
| L1 | [The Daily Star: Digital Commerce Guidelines 2021](https://www.thedailystar.net/law-our-rights/news/overview-the-digital-commerce-operation-guidelines-2021-2128871) | Delivery time rules |
| L2 | [bdnews24: 48-hour rule](https://bdnews24.com/business/bangladesh-orders-e-commerce-firms-to-release-products-in-48-hours) | Handover and refund rules |

Courier and payment companies change their APIs. Read the live docs again before you code against them.

---

## 15. Start now

1. Read this whole file, then `AGENTS.md`, then `db/schema.ts`.
2. Reply with: a 5-line summary of the job, the list of missing client facts from section 3 as one message the owner can forward, and anything in this file that does not match the code you see.
3. Then do **Phase 0 only**, report in the shape of section 13, and stop.

---

## Appendix A. Code that was tested on this repo

These samples were built and run on a copy of commit `1b6b7f6` on 29 December 2026. The build passed with no warnings. Use them as a start, not as the final code.

### A.1 Real 404s and category redirects: `proxy.ts`

Results: known products, categories and pages gave 200 (with a small test page at `/shop/[category]`, which the repo does not have yet). Unknown ones and a badly written address gave 404. `/shop?category=hoodies` gave 308 to `/shop/hoodies`. An unknown category went to `/shop`. Still to add: the `redirects` table.

```ts
import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { categories, cmsPages, products } from "@/db/schema";

const notFound = (request: NextRequest) =>
  NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });

function isCategory(slug: string) {
  const row = getDb()
    .select({ visible: categories.isVisible })
    .from(categories)
    .where(eq(categories.slug, slug))
    .get();
  return Boolean(row?.visible);
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Old links: /shop?category=hoodies -> /shop/hoodies
  if (pathname === "/shop" && searchParams.has("category")) {
    const slug = searchParams.get("category") ?? "";
    const url = request.nextUrl.clone();
    url.search = "";
    url.pathname = isCategory(slug) ? `/shop/${slug}` : "/shop";
    return NextResponse.redirect(url, 308);
  }

  const match = pathname.match(/^\/(shop|products|pages)\/([^/]+)$/);
  if (!match) return NextResponse.next();

  let slug: string;
  try {
    slug = decodeURIComponent(match[2]);
  } catch {
    return notFound(request);
  }

  const db = getDb();
  let found: boolean;
  if (match[1] === "shop") {
    found = isCategory(slug);
  } else if (match[1] === "products") {
    const row = db.select({ s: products.status }).from(products).where(eq(products.slug, slug)).get();
    found = row?.s === "published";
  } else {
    const row = db.select({ s: cmsPages.status }).from(cmsPages).where(eq(cmsPages.slug, slug)).get();
    found = row?.s === "published";
  }
  return found ? NextResponse.next() : notFound(request);
}

export const config = { matcher: ["/shop/:path*", "/products/:slug", "/pages/:slug"] };
```

### A.2 Uploaded photos: `app/media/[...path]/route.ts`

Results: a file added while the server was running gave 200. `next/image` could resize it. Attempts to leave the folder gave 404. Without the `turbopackIgnore` notes, the build warns that it is tracing the whole project.

```ts
import fs from "node:fs/promises";
import path from "node:path";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(_request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || "./data/uploads");
  const file = path.resolve(/*turbopackIgnore: true*/ root, (await ctx.params).path.join("/"));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(root + path.sep) || !type) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const body = await fs.readFile(file);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
```

### A.3 Cached product reads

Results: the `new Date()` error was gone from the log, and a price edit in the admin showed on the next page load.

```ts
// lib/storefront/cached-catalog.ts
import { cacheLife, cacheTag } from "next/cache";
import { getPublishedProductBySlug } from "@/lib/domain/catalog-service";

export async function getCachedProduct(slug: string) {
  "use cache";
  cacheTag("catalog");
  cacheLife("minutes");
  return getPublishedProductBySlug(slug);
}
```

```ts
// in each admin API route, straight after the save
import { revalidateTag } from "next/cache";

revalidateTag("catalog", { expire: 0 });
```
