# DRIP 4: WooCommerce-Level Upgrade Prompt

Every WooCommerce feature, run by the shop owner without a developer, ready for 1,00,000 users a month.

- DRIP 4 code checked: `akramrafid/drip-4`, `main` at `83c1bb8` (30 Dec 2026)
- WooCommerce code checked: `woocommerce/woocommerce`, version 11.6.0-dev, commit `05ec141` (31 Dec 2026)

## How to use this file (for the owner)

**Think about this first.** WooCommerce is free software and has almost all of this today. Building it again is a big job. This plan makes sense when you want to keep your own design and your own code. If the client only wants the features, compare it first with using WooCommerce behind your design.

If you go on with your own code:

1. Put this file in the main folder of the repo.
2. Order of work:

| Step | What | Why |
|---|---|---|
| 1 | Phase W0 of this file | Fixes problems that block real buyers |
| 2 | Phase W1 of this file | Makes the data safe. Do not take real orders before this |
| 3 | `drip4_landing_page_prompt.md` | The home page |
| 4 | Phases W2 to W9 of this file | WooCommerce features, then the final proof |

3. Paste the text from **Section 13, Start now** into your coding agent.
4. Let it do **one task at a time**, not a whole phase. Look at the result, then say "next task".
5. Answer the questions in **Section 12**.

**What will still need a developer.** Safety updates of the code a few times a month, a brand-new idea that is not in this list, and a new payment or courier company. It is the same with WooCommerce: somebody has to update it, and new ideas need a plugin or a developer.

---

## 1. Your role and your goal

You are a senior full-stack engineer, a system designer and a WooCommerce expert. You upgrade a working shop. You do not start again.

**Two tests decide if you are finished:**

- **The no-developer test (Section 9).** A person who cannot code does every daily, weekly and monthly job from the admin, on a laptop or a phone, without a terminal, a code file or a settings file.
- **The 1,00,000 users test (Section 4.2).** The shop stays fast and correct under the load written there, with one year of orders in the database.

"Every feature" means every row of the table in Section 5. Rows marked **Rare** are built last and are switched off at first.

Order of importance: 1 money, stock and personal data are right; 2 buyers can always order; 3 staff can do it alone; 4 speed; 5 looks.

---

## 2. Rules

1. Read `AGENTS.md`. This Next.js version differs from what you remember. Read the matching guide in `node_modules/next/dist/docs/` before you use a feature. For this file you need at least `background-jobs.md`, `keeping-pages-static.md`, `cdn-caching.md`, `how-revalidation-works.md`, `draft-mode.md` and `internationalization.md` in `app/guides`.
2. Read `docs/DECISIONS.md` and `docs/PROGRESS.md`. Decision D1 (one server with SQLite) is replaced by D14 below. D2 to D13 stay.
3. This file replaces Phases 7, 8 and 9 of `drip4_master_build_prompt.md` and the whole `woocommerce_level_ecommerce_upgrade_master_prompt.md`. Page layouts, copy rules and SEO details of the master prompt still hold.
4. If the code and this file disagree, trust the code and say so.
5. One task = one branch = one pull request. Never work on `main`. No deploy, no live keys, no real SMS or email, no real courier booking without the owner's clear yes.
6. Failing test first. Then `npm run check` and `npm run test:e2e`. All old tests must still pass.
7. Back up before each data change. Migrations only add. Remove an old column only in a later release, after nothing reads it.
8. The server decides price, stock, fees, tax, discount and permission. Always.
9. Every admin action needs a permission check, an audit log line without secrets, and a clear message.
10. Improve what exists. Look for it before you build: 45 tables, 64 API routes, 14 admin sections.
11. **WooCommerce is your reference for behaviour, not for code.** Read it to learn how a rule works (Appendix C). Do not copy its code; its licence (GPL) would then reach yours. Write your own.
12. Never invent shop facts, prices, tax rates or legal text. Ask (Section 12).
13. No fake features. A button that does nothing is worse than no button. If a part waits for a key or an account, say so on the screen.

---

## 3. What I found in your project

All of this was read in the code or measured on a copy. Test machine: 2 processor cores. The numbers show weak points; they are not a promise for your host.

### 3.1 Problems to fix first

| # | Problem | Proof | Task |
|---|---|---|---|
| 1 | **Data disappears on Vercel** | `db/index.ts` and `lib/media/upload.ts` use a temporary folder there. A new copy of the server starts again with only the six starting products: orders, reviews, photos and settings are gone | W1.2, W1.3 |
| 2 | **All shoppers share one limit** | `getClientIp()` in `lib/http/request.ts` returns `direct` for everyone unless `TRUST_PROXY=true`; `.env.example` says `false`. Test with 10 buyers at once: 15 orders went through, then **every** buyer was refused until the minute was over. For the bag it is 90 changes a minute for the whole shop | W0.1 |
| 3 | **The orders screen loads every order** | With 47,575 orders (about one year): 5.3 seconds and 81.7 MB | W0.2 |
| 4 | **Each COD order reads all old orders** | `getPhoneOrderHistory()` in `lib/domain/cod-service.ts`. 79 orders a second in a new shop, 12 after a year. With 10 buyers at once the wait goes from 0.07 to 0.75 seconds. Adding indexes alone did not help | W0.3 |
| 5 | **One heavy admin screen stops the shop** | Database calls block the only process. A shopper's bag waited 549 ms while an order export ran | W0.5, W1.2 |
| 6 | **Buyers without an email become one person** | `app/api/admin/customers/route.ts` groups by email, and COD buyers have none | W0.4 |
| 7 | **Timed jobs never run** | `cancelExpiredUnpaidOrders()`, `retryFailedNotifications()` and `cleanupStaleGuestCarts()` are called only by tests. Once online payment is on, an unpaid order would keep its stock for ever | W0.6 |
| 8 | **Staff get no message about a new order** | Only a low-stock alert exists, and it goes to `admin@drip4.store` when no email is saved | W0.7 |
| 9 | **A new delivery area does nothing** | The settings screen has "+ Add zone", but `resolveShippingZoneCodeForAddress()` knows only Dhaka, outside Dhaka and pickup. A shop in Sylhet cannot set a Sylhet price | W0.8 |
| 10 | **Every order empties the whole page cache** | `revalidateCatalogCache()` in `app/api/checkout/route.ts` | W0.9 |
| 11 | **"Tell me when it is back" is never sent** | Sign-ups are saved, but `stock_alerts.notified_at` is never set | W1.4 |
| 12 | **Order messages can get lost** | They are started inside the order request with `void send…()`. If the server stops, nobody tries again | W1.4 |
| 13 | **Product and category pages are built again for every visit** | Their header says `no-store`. 67 product pages a second against about 550 for the ready-made home page | W1.9 |
| 14 | **Keys need a developer** | Courier, SMS, email and payment keys are read only from `process.env` | W1.5 |
| 15 | **Pathao is only a name in a list** | The adapter answers "not configured yet" even with keys | W4.8 |
| 16 | **Vercel's free plan is not for shops** | Its rules allow only personal, non-commercial use | W1.1 |

### 3.2 What is already good. Keep it

Prices and totals worked out on the server; no double orders (`idempotencyKey`); stock history; strict order steps (`lib/domain/order-state.ts`); COD confirmation by call or SMS code; Bangladesh address picker; returns and exchanges; gift cards; points; staff roles; two-step sign-in; audit log; signed webhooks; private order links; SEO basics; 11 test files and 7 browser flows, on phone and desktop.

Some of these are better than plain WooCommerce. Do not weaken them to match it.

### 3.3 Score

Section 5 lists the WooCommerce features one by one, taken from its settings, screens, emails, reports, tools and API.

**Of 164 WooCommerce features, 31 work today, 63 work partly and 70 are missing.** Eight more rows are things that shops usually add with plugins.

Small options are grouped, so one row can hold several settings. Before you close a row, open the matching part of WooCommerce (Appendix C) and check that no option is forgotten.

---

## 4. System design for 1,00,000 users a month

### 4.1 How big is it really?

| | Number | How I got it |
|---|---|---|
| Users a month | 1,00,000 | Your goal |
| Visits a month | 1,50,000 | 1.5 visits each (a guess; change it when you have real numbers) |
| Pages a month | 7,50,000, about 25,000 a day | 5 pages a visit (a guess) |
| Busiest normal hour | 2,500 pages, less than 1 a second | 10% of the day in one hour |
| Orders | 3,000 a month, 100 a day | 2% of visits (a guess) |
| Big campaign minute | about 17 pages and 50 small requests a second | 1,000 people open the shop within one minute |

**In plain words:** 1,00,000 users a month is not a heavy load for good code. The danger is not speed. The danger is lost data, one part blocking all others, and nobody noticing a failure. The design below fixes those three.

### 4.2 The load test you must pass

On the test site, with 45,000 orders, 30,000 customers and 500 products in the database, for 10 minutes:

| Load | Pass when |
|---|---|
| 50 pages a second, mixed home, category, product | 95% of answers under 500 ms |
| 100 bag and search requests a second | 95% under 300 ms |
| 5 orders a second | 95% under 1 second, all totals right |
| 1,000 visitors arriving within one minute | no error page |
| 300 buyers at once for the last 10 pieces | exactly 10 orders |
| Staff open orders, reports and an export at the same time | shoppers feel nothing: the numbers above still hold |
| One app copy is stopped in the middle | no saved order and no message is lost |

This is far above the campaign minute in 4.1. That is on purpose.

### 4.3 Decisions

Write these into `docs/DECISIONS.md`.

| # | Decision | Reason |
|---|---|---|
| D14 | **Postgres replaces SQLite, before new features.** Replaces D1 | The site is on Vercel, which has no permanent disk. D1 itself said: plan this move if the owner wants Vercel. It also gives restore to any minute, more than one app copy, and heavy admin work that no longer blocks shoppers. The code has 513 direct database calls and 22 transactions today; every new feature adds more, so the move is cheapest now |
| D15 | Photos, videos and files go to S3-type storage behind a CDN | No disk needed, no lost photos, fast delivery |
| D16 | One app and one database. No microservices, no Kubernetes, no Redis | 4.1 shows there is no need. Fewer parts, fewer failures, no server expert |
| D17 | App and database sit in the **same region: Singapore** | One order makes 45 database calls. New Vercel projects run in Washington, D.C. by default. With the app there and the database in Singapore, each call crosses the world and one order takes many seconds |
| D18 | Public pages are ready-made and refreshed by tag. Bag, name and live stock are loaded by the browser | 8 times more pages a second in the test |
| D19 | Slow or repeated work goes into a `jobs` table | Nothing is lost, everything is tried again, staff can see it |
| D20 | Limits count each shopper, not the whole shop | Problem 2 |
| D21 | Everything the owner may want to change is in the database and has a screen | The no-developer test |
| D22 | Rare features are modules with a switch, off at first | A simple admin for a small shop |
| D23 | Three copies: own computer, test site, live site. Each has its own database, storage and keys | Safe tries |
| D24 | Money stays in whole paisa. Times are saved in UTC and shown in Asia/Dhaka | Already so; keep it |

**If the owner says no to Postgres:** keep SQLite, move to one server or a host with a permanent disk, run exactly one app process, copy the database to other storage all the time (for example with Litestream), and skip D17. Then problem 5 stays: every heavy query must be made small. Write the choice down as D14.

### 4.4 The picture

```text
 Shopper's phone ──► CDN: ready pages, photos, video
                       │ (only what is not ready-made)
                       ▼
                 App copies, Next.js, Singapore ◄── Owner and staff: /admin
                   │         │            │
                   ▼         ▼            ▼
             Postgres    Storage      Payment, courier,
             Singapore   photos,      SMS and email
             shop data,  files,       companies
             jobs,       backups          ▲
             limits                       │
                   ▲                      │
 Timer, each minute ──► /api/cron/jobs ──►┘  job runner
 Watchers: uptime check, error log, job alarm ──► message to the owner
```

### 4.5 What happens, step by step

**A shopper opens a product.** The CDN gives a ready page. The browser then asks for the live stock of the sizes and the bag. If the page is old, the CDN still answers at once and fetches a new one in the background.

**A shopper orders.**

1. The app checks the limit for this visitor and this phone number.
2. One database transaction starts.
3. Same order key seen before → give back the first order.
4. Work out prices, discounts, delivery, fees and tax again on the server.
5. Take stock with one safe update per size: "take 1 only if at least 1 is left". Always in the same order of ids, so two orders can never lock each other out.
6. Save the order, its lines, its history and the **jobs** (SMS, email, staff alert, webhook).
7. The transaction ends. Everything is saved, or nothing is.
8. Answer the shopper. Only now start the jobs.
9. Refresh the page of a product only if a size changed between "in stock", "low" and "sold out".

**Staff save a price.** Check permission → save → audit log → refresh only that product, its category and the home page.

**A message fails.** The job waits 30 seconds, 1, 2 and 4 minutes, then turns red in Tools → Background jobs and the owner gets a message.

### 4.6 What is ready-made and what is live

| Page or data | How | Refreshed by |
|---|---|---|
| Home, category, product, blog, pages, size guide | Ready-made, kept at the CDN | Tags: `product:<id>`, `category:<id>`, `home`, `menus`, `settings`, `post:<id>` |
| Filter and search results | Built on request, kept 60 seconds | Time |
| Live stock of one product | Small API, kept 5 seconds | Time |
| Bag, checkout, account, order pages, admin | Never kept. `no-store` | |
| Photos and video | Kept one year; a new file gets a new name | |

### 4.7 Limits

| Action | Counted by | Limit | Ceiling per network address |
|---|---|---|---|
| Change the bag, ask for a total | visitor | 60 a minute | 1,200 a minute |
| Place an order | visitor, and phone number | 5 in 10 minutes; 5 an hour per phone | 100 a minute |
| Ask for an SMS code | phone number | 3 in 15 minutes, 10 a day | 60 a minute |
| Sign in | account | 5 wrong tries, then wait 15 minutes | 100 a minute |
| Track an order | visitor | 20 a minute | 300 a minute |
| Review, sign-up, stock alert | visitor | 10 an hour | 100 an hour |

- "Visitor" = a random id in a signed cookie. A request without the cookie falls back to the address, with one tenth of the ceiling.
- The ceiling is high on purpose: phone companies often put many customers behind one address.
- Read the visitor's address only from the header your own host sets. Write a test for each host you support.
- Put these numbers in settings, so staff can change them on a campaign day.

### 4.8 Database rules

1. Never load a whole table. Lists get 50 rows with "older than this one" paging on `(created_at, id)`.
2. Sums are made by the database, not in JavaScript.
3. Every list filter has an index. Start with Appendix A.4.
4. Search uses `pg_trgm`, so part of a phone number, a name or a small typing mistake still finds the row.
5. Stock changes only through one function, and every change writes a `stock_movements` row.
6. Lock in one fixed order: variants by id, then coupon, gift card, points.
7. Daily numbers for reports are kept in summary tables. The dashboard never adds up a year of orders on each visit.
8. Archive, do not delete: orders, customers and products get `deleted_at`. A nightly job removes them for good after 30 days, except what the law or the accounts need.

### 4.9 Background jobs

| Job | When |
|---|---|
| Send SMS, email, staff alert, webhook | At once, up to 5 tries |
| Cancel unpaid online orders, free their stock | Every 5 minutes |
| Free old stock holds | Every minute |
| "It is back in stock" messages | When stock goes from 0 to more |
| Ask the courier where a parcel is | Every 30 minutes for parcels on the way |
| Make photo sizes | After an upload |
| Import or export a file | When staff start it, with a progress bar |
| Review request, left-behind bag, other automatic messages | At the time staff set |
| Product feed for Google and Meta | Every 6 hours |
| Daily sums for reports | Every night, and again for a day that changed |
| Clean old guest bags, sessions, limits, trash | Every night |
| Backup copy to a second place | Every night at 3:00, Dhaka time |
| "What needs work today" message to the owner | Every morning at 9:00, if switched on |

Each job type has its own code in `lib/jobs/`, may run twice without harm, and has a time limit.

### 4.10 Backup and watching

- **Backup:** restore to any minute of the last 7 days at the database company, plus a nightly copy in a second place: keep 7 daily, 4 weekly, 6 monthly. Photos too.
- **Restore test:** once before launch and then every 3 months, on the test site. Write down how long it took.
- **Button in the admin:** "Make a backup now" and "Download". Only the owner sees it.
- **`/api/health`** checks the database, the storage, the age of the oldest waiting job and the last backup.
- **Uptime check** from outside, every minute, with a message to the owner.
- **Error log** without names, phones, addresses or keys.
- **Alarm** when: a job failed 5 times, no backup for 26 hours, more than 1% errors in 5 minutes, SMS credit is low, no order for a time that is not normal for this shop.

### 4.11 Rough monthly cost

| Part | Example | Price seen on 31 Dec 2026 |
|---|---|---|
| App | Vercel Pro | from $20 per developer seat |
| Database | Neon Launch, Singapore | pay for use, $0.106 per unit-hour. The smallest size (0.25 unit) on all month is about $19 |
| Storage | Cloudflare R2 | 10 GB free, then $0.015 per GB a month, no fee for downloads |
| SMS | A local SMS company | per message; ask for a price |
| Domain | | yearly |

My estimate: **about $40 to $70 a month** plus SMS and the domain. Check the prices again before you buy. These companies need a card that can pay in dollars. The names are examples: any host for Next.js, any managed Postgres and any S3-type storage will do.

### 4.12 When the shop grows

Watch the signs, not the number of users.

| Sign | Then |
|---|---|
| Database busy over 60% for 15 minutes at the peak | One size bigger. That is a setting |
| Reports slow down orders | A read-only copy of the database for reports |
| Jobs wait longer than 2 minutes | More job runners, then a queue service |
| Search over 300 ms with 5,000 or more products | A search service |
| 5,00,000 users a month or more | Repeat the load test at 5 times the numbers of 4.2 and fix what breaks first |

---

## 5. WooCommerce features against DRIP 4

**Yes** = works today. **Partly** = some of it works. **No** = missing. "Phase" says where you build it; "LP" is the landing page file.

### 5.1 Products

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| P1 | Simple product | Partly: every product needs sizes | One hidden variant, no size question for the shopper | W2 |
| P2 | Product with variants | Partly: size and colour only | Any options: size, colour, material, length… | W2 |
| P3 | Attributes and their values, shared by all products; colour and photo swatches | No | Attribute screen, swatches, filter pages | W2 |
| P4 | Make all variants with one click; change price or stock of many | No | Variant table with bulk tools | W2 |
| P5 | Own price and sale price per variant | Partly: price in the data, no box, no sale price | Both, in the variant table | W2 |
| P6 | Own photo per variant | No | Photo picker per variant | W2 |
| P7 | Categories with parents, photo, order, text | Partly: flat; no screen; cannot be edited or deleted | Full category screen | W2 |
| P8 | Tags | No | Tags and tag pages | W2 |
| P9 | Brands | No | Brand, logo, brand page | W2 |
| P10 | SKU | Yes | | |
| P11 | Barcode numbers (GTIN, UPC, EAN, ISBN, MPN) | No | Field per variant, unique check | W2 |
| P12 | Normal price, sale price, sale dates | Yes | | |
| P13 | Cost of goods and profit | No | Cost per variant, hidden from most roles | W2 |
| P14 | Weight, size of the parcel, delivery class | No | Fields per product and variant | W2 |
| P15 | Upsells and cross-sells picked by staff | Partly: automatic suggestions only | Pick by hand, automatic as a backup | W2 |
| P16 | Sold one per order; lowest and highest quantity | Partly: fixed limit of 50 | Rules per product | W2 |
| P17 | Note after purchase | No | Text on the order page and message | W2 |
| P18 | Short and long text with headings, lists, photos | Partly: plain text | Simple text editor, safe output | W2 |
| P19 | Featured, hidden, only in search, password | Partly: Featured has no switch | "Where to show it" box | LP, W2 |
| P20 | Draft, preview, publish later | Partly: draft only | Preview link, publish date | W2 |
| P21 | Copy a product | No | "Copy" button, new draft | W2 |
| P22 | Quick edit and bulk edit | No | In the list | W2 |
| P23 | Trash and restore | Partly: archive | Trash with 30 days | W2 |
| P24 | Photo gallery with order and alt text | Partly: order fixed, alt text is the name | Drag to sort, alt text box | W2 |
| P25 | Video in the gallery | No: a data field without a use | Upload and player | LP, W2 |
| P26 | CSV import and export with column matching | Partly: paste only, few columns, no preview | File upload, preview, errors per row, WooCommerce columns | W2 |
| P27 | Reviews with stars, approval, reply, verified buyer | Partly: phone-only buyers can never be verified; no photos | Review by private order link | LP |
| P28 | Sort by newest, best selling, rating, price | Partly: price only | All sorts | W2 |
| P29 | Filters: attribute, price, rating, stock | Partly: size, colour, price, stock | Any attribute, rating | W2 |
| P30 | Search | Partly: exact letters | Typing mistakes, Bangla and English words | W2 |
| P31 | Related and recently seen products | Yes | | |
| P32 | Wishlist | Partly: signed-in people only | Guests too, share link | W4 |
| P33 | Save for later in the bag | No | Button in the bag | W4 |
| P34 | "Tell me when it is back" | Partly: saved, never sent | Send, and list the wishes per product | W1 |
| P35 | Grouped product | No | Rare | W8 |
| P36 | Link to a product on another site | No | Rare | W8 |
| P37 | Virtual product (no delivery) | No | Rare | W8 |
| P38 | Downloads: files, limits, end date, log | No | Rare | W8 |

### 5.2 Stock

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| S1 | Stock per variant | Yes, with full history | | |
| S2 | Low-stock level and alert | Partly: level has no box; alert has a wrong address | Box per variant, right receivers | W0, W2 |
| S3 | Hold stock while the buyer pays | Yes | | |
| S4 | Order when out of stock (backorder) | Partly: in the data, no switch | Switch and shopper text | W2 |
| S5 | Hide sold-out items; choose how stock is shown | No | Two settings | W2 |
| S6 | Change much stock at once | Partly: one by one or CSV | Stock-count screen | W2 |

### 5.3 Orders

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| O1 | Order steps | Yes, stricter than WooCommerce | | |
| O2 | Make an order by hand | Partly: the API works, no screen | Screen for phone and Messenger orders | W3 |
| O3 | Edit products, price, fee, delivery, coupon, address | No | Edit until packed, with history | W3 |
| O4 | Notes for staff and for the buyer | Partly: the buyer gets no message | Send the note | W3 |
| O5 | Full and part refund, stock back | Yes | | |
| O6 | Send the order details, a payment link or an alert again | No | "Send again" menu | W3 |
| O7 | Buyer pays an unpaid order later | No | Private pay link | W3 |
| O8 | Invoice, packing slip, parcel label | Partly: browser print of one invoice | Clean prints, many at once | W3 |
| O9 | Search, filters, pages, columns | Partly: fast list, 50 orders at a time | More filters, saved views | W3 |
| O10 | Change many orders at once | No | Confirm, pack, print, export, cancel | W3 |
| O11 | Export orders | Yes | | |
| O12 | Where the order came from | No | First and last source of the visit | W3 |
| O13 | Several parcels and tracking numbers | Partly: one active parcel | Many parcels, part deliveries | W3 |
| O14 | Import tracking numbers | No | CSV | W3 |
| O15 | Cancel unpaid orders by itself | Partly: the code is never run | Timed job | W0, W1 |
| O16 | Buyer cancels, or asks to undo the order | Yes, with exchange | | |
| O17 | Order again | No | Button in the account | W3 |
| O18 | Trash and restore orders | No | With rights check | W3 |
| O19 | Own style of order number | Partly: fixed style | Prefix setting | W3 |
| O20 | Order tracking page | Yes | | |

### 5.4 Customers and accounts

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| C1 | Order without an account | Yes | | |
| C2 | Register, sign in, forgot password | Partly: email needed | Sign in with phone and SMS code | W3 |
| C3 | Make an account while ordering | No | One tick after the order | W4 |
| C4 | Account pages: orders, addresses, own details, downloads | Partly: own details cannot be changed | Fill the gaps | W3 |
| C5 | Customer list with orders and money spent | Partly: phone buyers are mixed into one | One person per phone number | W0 |
| C6 | Customer page: history, average, notes | No | Page with tags and notes | W3 |
| C7 | Find groups: spent over, last order before, area | No | Filters, saved groups, CSV | W3 |
| C8 | Check that an email is real | No | Link by email | W8 |
| C9 | Buyer downloads own data | Yes | | |
| C10 | Delete a person's data on request | No | Request, check, erase | W8 |
| C11 | Delete old data by itself | No | Time per type | W8 |

### 5.5 Bag and checkout

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| K1 | Bag drawer and bag page | Yes | | |
| K2 | Coupon box in the bag | Partly: only at checkout | In the bag too | W4 |
| K3 | Delivery price before checkout | Partly: fees shown, no total for my area | Pick a district, see the total | W4 |
| K4 | Cross-sells in the bag | Partly: automatic | Chosen by staff | W4 |
| K5 | Extra fees | No | COD fee, gift wrap, by rule | W4 |
| K6 | Turn checkout fields on, off or required; add own fields | No | Field editor | W4 |
| K7 | Different billing address | No | Optional | W4 |
| K8 | Order note | Yes | | |
| K9 | Terms box and own text | Partly: one fixed line | Setting | W4 |
| K10 | Address suggestions | Yes, for all of Bangladesh | | |
| K11 | Change the words and blocks of bag and checkout | No | Text editor, block switches | W6 |
| K12 | Limit on too many checkouts | Yes, for each shopper and each phone number | | |
| K13 | Thank-you page | Yes | | |

### 5.6 Payments

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| Y1 | Cash on delivery | Yes, with confirmation and blocked numbers | | |
| Y2 | Bank transfer | Yes | | |
| Y3 | Cards and wallets through a payment company | Partly: SSLCommerz and bKash code exists, never proven with a real account; keys need a developer | Keys in the admin, real tests | W1, W4 |
| Y4 | Order, name, text and on/off of each method | Partly: no order | Drag to sort | W4 |
| Y5 | Method only for some areas, amounts, delivery ways | Partly: a few COD rules | Rules per method | W4 |
| Y6 | Refund through the payment company | No | Where the company allows it | W4 |
| Y7 | Test mode and payment log | Yes | Show the log on the order | W4 |
| Y8 | Saved cards | No | Rare: only if the company offers it | W8 |
| Y9 | Cheque | No | Rare | W8 |
| Y10 | PayPal, Stripe | No | Not planned: Stripe does not take businesses registered in Bangladesh. Ask the client about PayPal | |

### 5.7 Delivery

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| D1 | Areas (zones) | Partly: new areas are ignored | Own areas by district and thana | W0, W4 |
| D2 | Flat price | Yes | | |
| D3 | Free delivery from an amount, or with a coupon | Partly: no "both needed" rule | All four rules | W4 |
| D4 | Pick up at the shop | Partly: one place | Many places, with hours | W4 |
| D5 | Several ways per area (normal, express) | No | Ways per area | W4 |
| D6 | Price by class, weight or number of pieces | No | Rules per way | W4 |
| D7 | Tracking links of delivery companies | Partly: Steadfast and RedX; Pathao is only a name | Pathao, own companies | W4 |
| D8 | Sell or deliver only to some places | No | Allow and block lists | W4 |

### 5.8 Tax

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| T1 | Prices with or without tax | Yes | | |
| T2 | Several tax classes, tax per product | No: one rate for all | Normal, reduced, zero | W4 |
| T3 | Rates by place, CSV import | No | Table and import | W4 |
| T4 | Rounding, "incl. VAT" text, how totals are shown | Partly: one label | Settings | W4 |
| T5 | Tax report | Partly: one sum | By rate and date | W7 |

### 5.9 Coupons and marketing

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| M1 | Percent, fixed amount, free delivery | Yes | | |
| M2 | Fixed amount per product | No | New type | W5 |
| M3 | Dates, lowest spend, limit per code and person | Partly: screen has no edit and no start date | Full form | W5 |
| M4 | Highest spend, skip sale items, leave out products or categories | No | Rules | W5 |
| M5 | Only for some phones or emails; only for X pieces | No | Rules | W5 |
| M6 | One coupon alone or several together | Partly: one only | Setting per coupon | W5 |
| M7 | Product list for Google and Meta | No | Feeds | W5 |
| M8 | Ask for a review after delivery | No | Timed message | W5 |

### 5.10 Messages

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| E1 | Messages to the buyer for each step | Yes, email and SMS | | |
| E2 | Messages to staff: new, cancelled, failed order | No | Receivers per event | W0 |
| E3 | New account, password reset | Partly: reset only | Welcome message | W5 |
| E4 | Change text, on and off | Yes | | |
| E5 | Look: logo, colours, footer, preview, test | Partly: plain text; test by email | Designed email, preview, test SMS | W5 |
| E6 | Send in the background and try again | Partly: by hand | Jobs | W1 |
| E7 | Push message on the owner's phone | No | Phone app | W8 |

### 5.11 Reports

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| R1 | Dashboard | Yes | "Today" list on top | W3 |
| R2 | Money report by date, compared with the time before | Partly: no comparing | Compare | W7 |
| R3 | Reports: orders, products, variants, categories, coupons, tax, stock, customers | Partly: one page | One report each | W7 |
| R4 | Filters and own columns | No | Same tool in every report | W7 |
| R5 | Export every report | Partly: orders, products | CSV everywhere | W7 |
| R6 | Report by source of the order | No | Ads against orders | W7 |

### 5.12 Building the site (WooCommerce with WordPress)

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| B1 | "Coming soon" page | No | Switch and password | W6 |
| B2 | Change the home page by blocks | No: texts and photos are in the code | Section editor | W6 |
| B3 | Pages with blocks | Partly: text with marks | Same editor | W6 |
| B4 | Blog: categories, tags, publish later | Partly: posts only | Fill the gaps | W6 |
| B5 | Menus | No: fixed in the code | Menu editor | W6 |
| B6 | Logo, colours, fonts | Partly: three ready looks | Look editor | W6 |
| B7 | Media library | No: upload only | Library | W6 |
| B8 | Shop notice bar | Yes | | |
| B9 | Titles and descriptions for Google | Partly: not for categories | All page types | W2, W6 |
| B10 | Redirects | Partly: automatic, no screen | Screen, list of broken links | W6 |
| B11 | More languages | No | Bangla and English | W6 |
| B12 | Breadcrumbs and data for Google | Yes | | |
| B13 | Money format | Partly: fixed | Setting | W8 |
| B14 | `llms.txt` for AI search | No | Rare | W8 |

### 5.13 Tools and connections

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| Z1 | Setup guide | Partly: a small check list | Steps with links | W7 |
| Z2 | System status report | No | Status page | W7 |
| Z3 | Logs | Partly: audit and messages | One log screen | W7 |
| Z4 | Tools: empty cache, count again, make photos again | No | Tools page | W7 |
| Z5 | List of background jobs | No | Jobs screen | W1 |
| Z6 | Export and import of settings | No | File, without keys | W7 |
| Z7 | Database updates | Yes, by itself | | |
| I1 | API keys with rights | Yes | | |
| I2 | API for all data | Partly: products, orders, stock | Customers, coupons, reviews, settings… | W7 |
| I3 | Webhooks for 16 events | Partly: 6 events, try again by hand | All events, automatic tries | W7 |
| I4 | Commands for developers | Partly: 3 commands | Same tools as Z4 | W8 |
| I5 | Connect an AI helper (MCP) | No | Rare, read-only first | W8 |

### 5.14 Staff, shop counter, phone

| ID | WooCommerce feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| A1 | Staff roles | Yes: 5 roles | | |
| A2 | Change a role on the screen | No: only by the API | In the staff screen | W3 |
| A3 | Own roles with chosen rights | No | Role editor | W8 |
| H1 | Shop counter (POS): sell, print, refund, staff | No | Counter screen | W8 |
| H2 | Barcode scan | No | Phone camera and scanner | W8 |
| H3 | Phone app with alerts | No | App that installs from the browser | W8 |

### 5.15 Things most shops add with plugins

They are not in the WooCommerce core, but owners expect them.

| ID | Feature | DRIP 4 today | Build | Phase |
|---|---|---|---|---|
| X1 | Backup and restore from the admin | No: command line only | Screen | W1 |
| X2 | Left-behind bag messages | No | With clear consent | W5 |
| X3 | Buy 2 get 1, set price, more pieces cheaper | No | Offer rules | W5 |
| X4 | Gift cards and points | Yes | | |
| X5 | Contact form with inbox | No | Form and inbox | W6 |
| X6 | WhatsApp button | Partly: only when a number is saved | Text per page | LP |
| X7 | COD money check against the courier's list | No | Match and show what is missing | W4 |
| X8 | Two-step sign-in and audit log | Yes | | |

---

## 6. The phases

Each numbered item is **one task and one pull request**. The codes in brackets point to the rows of Section 5.

### Phase W0. Fix what blocks buyers today

Small changes on today's code. No new design. This phase can go live alone.

- **W0.1 Limits per shopper [K12].** Change `checkRateLimit()` and its 17 calls to the rules of 4.7. Add the signed visitor cookie. Until this is live, tell the owner to set `TRUST_PROXY=true` on the host. *Done when:* 50 buyers with different phones can order in the same minute, one buyer is stopped after 5, and a request with a false address header gains nothing.
- **W0.2 Orders list [O9].** `app/api/admin/orders/route.ts`: filter, search and page in SQL, 50 rows, "load more", all items in **one** query, short rows only (no full address in the list). *Done when:* under 300 ms and under 60 KB with 45,000 orders.
- **W0.3 COD check.** `getPhoneOrderHistory()`: ask the database for this one phone number. Phone numbers are already saved in one form. Add the index. *Done when:* an order takes the same time with 0 and with 45,000 old orders.
- **W0.4 Customers [C5].** One person = one phone number. If there is no phone, use the email. Joined, counted and paged in SQL.
- **W0.5 No more whole tables.** Rewrite these 25 reads with a filter, a limit or a sum: `app/api/admin/customers/route.ts` (2), `app/api/admin/orders/route.ts` (1), `lib/domain/catalog-service.ts` (1), `lib/domain/cod-service.ts` (1), `lib/domain/inventory.ts` (1), `lib/domain/overview-service.ts` (9), `lib/domain/reports-service.ts` (5), `lib/domain/returns-service.ts` (2), `lib/domain/reviews-service.ts` (2), `lib/domain/staff-service.ts` (1). Add a test that fills 5,000 orders and fails when an admin screen takes over 500 ms.
- **W0.6 Timed jobs [O15].** One route `/api/cron/tick`, protected by `CRON_SECRET`, that runs the three forgotten functions and `releaseExpiredReservations()`. Call it every minute if the host allows it. W1.4 replaces it.
- **W0.7 Tell the staff [E2, S2].** New settings: who gets a message, by phone and by email, for each event: new order, payment to check, return asked, message failed, low stock. Remove the made-up address `admin@drip4.store`. When nobody is set, show a red note on the dashboard instead of sending.
- **W0.8 Delivery areas [D1].** Checkout must use the areas that staff save: first an area by thana, then by district, then Dhaka or outside Dhaka. Same rule on the server and on the page. Add a small test box in the settings: choose a district and a thana, see which area and price win. *Done when:* a "Sylhet" area at ৳60 is used for a Sylhet address and for no other.
- **W0.9 Page cache.** After an order, refresh only products whose stock word changed. Never the whole `catalog` tag.
- **W0.10** Delete `/enigma` and its component, if the landing page file has not done it.

### Phase W1. Safe base

- **W1.1 Accounts (the owner does this, you write the steps).** A host plan that allows a shop, a managed Postgres, S3-type storage, the domain. App and database in Singapore. On Vercel, set the function region to `sin1`; the default is Washington.
- **W1.2 Move to Postgres [D14].** In this order, each step with green tests:
  1. Write tests that hold today's results: totals, stock, refunds, coupons, points, returns. Run them on the old code first.
  2. New schema with `drizzle-orm/pg-core`: real `boolean`, `timestamptz`, `jsonb`; `integer` for paisa and `bigint` for sums; foreign keys; the indexes of Appendix A.4.
  3. `getDb()` gives a pooled Postgres client. Read the database company's guide for your host. Small pool per app copy; use the pooled address.
  4. Make the services `async`, one file at a time: `inventory`, `orders-service`, `cart-service`, `promotions-service`, `returns-service`, payments, then the rest. Turn on the lint rule against forgotten `await` (`@typescript-eslint/no-floating-promises`). A forgotten `await` on a stock change is the worst mistake you can make here.
  5. SQLite ran one writer at a time, so some code is safe only by luck. Go through all 22 transactions. Every "read, then write" becomes one safe update or a row lock (Appendix A.1). Test each with 50 calls at once.
  6. Unit tests on PGlite (fast, no server). Tests with many calls at once on a real Postgres in CI.
  7. A copy script: SQLite file → Postgres, with row counts and money sums compared. Use it for any real data, then throw it away.
- **W1.3 Files [D15].** One small module `lib/media/storage.ts` with two drivers: storage for the test and live site, disk for your own computer. Make 400, 800, 1200 and 1600 px WebP copies in a job. Serve them from the CDN address with a custom image loader, so the host does not charge for each resize. Delete a file only when nothing uses it.
- **W1.4 Jobs [E6, Z5, P34, O15].** Table and code from Appendix A.2. Start new jobs right after the answer with `after()`; a timer calls `/api/cron/jobs` every minute for the rest. Move all `void send…()` calls and webhooks to jobs. Admin screen: waiting, running, failed; "try again", "stop". Send the waiting "back in stock" messages. SMS and email companies may get the same job twice after a crash, so save their message id and send the job id with the request where they support it.
- **W1.5 Keys in the admin [Y3].** Screen "Connections": SMS, email, couriers, payments, Google, Meta. Saved with AES-256-GCM; the key for that comes from `SETTINGS_KEY`. After saving, show only the last 4 letters. Each has a "Test" button and a switch test/live. Only the owner can change them; the audit log says who and when, never the value. The old env values are read only when the table is empty.
- **W1.6 Watching.** 4.10: health route, error log, alarms, uptime check.
- **W1.7 Backups [X1].** 4.10: nightly copy, admin buttons, one real restore on the test site.
- **W1.8 Test site [D23].** Own database, storage and keys, a password, `noindex`, a bar "Test site", couriers and payments in test mode, SMS and email only to a list of allowed numbers.
- **W1.9 Ready-made pages [D18].** Home, category, product, blog and info pages must be static. On the product page, `?size=` is read on the server today, which makes the page dynamic: read it in the browser. `proxy.ts` asks the database on each visit to a product, category, page or post; keep the correct 404 but use a short list of live addresses kept in memory for 60 seconds. *Done when:* the header of `/products/black-full-sleeve` no longer says `no-store`, and the page gives at least 5 times more answers a second than before.
- **W1.10 Load test.** Put `scripts/load/` in the repo: fill one year of data, visitors, buyers, "last 10 pieces". Run it on the test site and save the numbers in `docs/LOAD_TEST.md`.

**Do the landing page file now.**

### Phase W2. Products and stock

- **W2.1 Options and variants [P1, P2, P3].** Tables `attributes`, `attribute_terms`, `product_options`, `variant_option_values`. Move size and colour into them. Keep the old `size` and `color` columns filled until no code reads them. Old orders keep their saved names.
- **W2.2 Product form [P14 to P20, P24, P25].** Steps: Basics, Photos, Price, Sizes and stock, Delivery, Goes well with, Google, More. Saves a draft by itself. Preview by private link. Publish now or on a date. Shows what is missing before publishing.
- **W2.3 Variant table [P4, P5, P6, P11, P13, S2, S4].** Edit in the table like a spreadsheet: price, sale price, stock, low level, backorder, cost, barcode, photo, weight. "Make all variants". Bulk: set, raise or lower a price by amount or percent; set stock; switch on or off.
- **W2.4 Categories, tags, brands [P7, P8, P9, B9].** Create, edit, sort by dragging, hide, parent, photo, intro, FAQ, Google texts. A category with products cannot be deleted without choosing a new one. A changed address makes a redirect by itself.
- **W2.5 Product list [P21, P22, P23].** Filters, quick edit in the row, bulk edit, copy, trash with restore. Undo for 10 seconds after a bulk change.
- **W2.6 Import and export [P26].** Upload a file, match the columns, see a preview with errors per row, then import in a job. Can update by SKU or create drafts. Understands the column names of WooCommerce, so an old shop can move in. Photos from links are copied to your storage. A file that starts a cell with `=`, `+`, `-` or `@` must not run in Excel.
- **W2.7 Stock tools [S5, S6].** Count screen: scan or search, type the counted number, see the difference, save with a reason. Settings for sold-out items and stock words.
- **W2.8 Shop pages [P28, P29, P30].** Sort by newest, best selling, rating, price. Filter by any option and rating. Search that forgives typing mistakes and knows Bangla and English words for the same thing; staff can add words.

*Done when:* a new shirt with 3 colours, 4 sizes, own photos and prices is online in under 10 minutes on a phone, without help.

### Phase W3. Orders and customers

- **W3.1 "Today" page [R1].** Orders to confirm, payments to check, orders to pack, parcels with no news for 3 days, returns waiting, low stock, failed messages. One tap goes to the list.
- **W3.2 Order list [O9, O10].** Filters: date, step, payment, area, source, courier, staff. Saved views. Bulk: confirm, pack, print, book a courier, export, cancel. Each order gets its own result: "18 done, 2 not: …".
- **W3.3 Order by hand [O2].** Phone first: old buyers fill in by themselves. Find products, pick sizes, same address picker, discount with a reason, source (phone, Messenger, Instagram, shop). Same service as checkout, so the same rules hold.
- **W3.4 Edit an order [O3].** Until it is packed. Stock, totals and history are changed in one transaction. The buyer gets the new total. A paid order that becomes cheaper asks for a refund; one that becomes dearer makes a pay link.
- **W3.5 Pay link [O7]** with an end date. Works once.
- **W3.6 Print [O8].** Invoice, packing slip, parcel label (10×15 cm) with the COD amount and a barcode. Many orders in one PDF.
- **W3.7 Parcels [O13, O14].** Several per order, part deliveries, CSV of tracking numbers.
- **W3.8 Messages from the order [O4, O6].** "Send again", note to the buyer by SMS or email, and a list of all that was sent.
- **W3.9 Source of the order [O12].** Save the first and last source of the visit (campaign, website, direct) without personal data. Show it on the order.
- **W3.10 Customers [C6, C7].** Page per person: orders, delivered and refused, money spent, notes, tags. Join double persons by hand, with undo. Groups by rules. CSV.
- **W3.11 Phone sign-in [C2].** SMS code. After the code is right, old orders of that number appear in the account. Never before.
- **W3.12 Small things [C4, O17, O18, O19, A2].** Own details, order again (says what is sold out), trash, number style, change of staff role.

*Done when:* one person can take, change, pack, print, send and close 20 orders from a phone without the computer.

### Phase W4. Checkout, delivery, payments, tax

- **W4.1 Delivery [D1, D3 to D6, D8].** An area has several ways. A way has a name, days, a price rule (flat, by weight, by pieces, by class), a free-from rule (amount, coupon, either, both), and hours for a pick-up place. "Try an address" shows which price wins and why.
- **W4.2 Fees [K5].** Rules by payment way, area or amount. Shown as an own line, taxed if the setting says so.
- **W4.3 Checkout fields [K6, K7, K9].** On, off, required, label, help text, order. Own fields: text, choice, tick, date. Name, phone and address can never be switched off.
- **W4.4 Bag [K2, K3, K4, P32, P33].** Coupon, total for my district, chosen suggestions, save for later, wishlist for guests.
- **W4.5 Payments [Y3 to Y7].** Sort by dragging; rules per method. Prove SSLCommerz and bKash with the client's own test account first, then one small real payment and its refund, by the owner. A payment counts only after the server has asked the payment company. Late, double and wrong-amount answers have tests.
- **W4.6 Tax [T1 to T4].** Classes, rates by place, rounding per line or per order, texts. **Ask the client's accountant for the rates.** Do not write any rate into the code.
- **W4.7 Account after the order [C3].** One tick on the thank-you page.
- **W4.8 Couriers [D7].** Real Pathao booking next to Steadfast and RedX, price before booking, cancel, status by webhook and by timed check. A "test" booking can never be mistaken for a real one.
- **W4.9 COD money check [X7].** Upload the courier's payment list. Match it with the orders. Show: paid, missing, wrong amount, returned but not sent back.

*Done when:* the owner adds an area, a fee and a pick-up place alone, and 20 example baskets give the same totals as a hand calculation.

### Phase W5. Coupons, messages, marketing

- **W5.1 Coupons [M1 to M6].** All types and rules, edit, copy, start date, "test this coupon" with a sample bag. One order of working out: product offers, then coupons, then points and gift cards, then delivery, then tax. Write that order down and test it.
- **W5.2 Offers [X3].** Buy X get Y, set price, more pieces cheaper. Never together with a coupon unless staff allow it.
- **W5.3 Message look [E3, E5].** Logo, colours, footer, preview on phone and computer, test email and test SMS. SMS shows its length and the number of parts: a Bangla SMS fits only 70 letters.
- **W5.4 Automatic messages [M8, X2].** Review request, left-behind bag, back in stock, thank you. Each has a switch, a waiting time, a text and numbers: sent, opened, orders. Only to people who said yes. A stop link in each. Quiet hours 22:00 to 9:00. Off at first.
- **W5.5 Product feeds [M7]** for Google Merchant Center and Meta, from the same data as the product page. Check first that the client's account and country are accepted.

### Phase W6. Build the site without code

- **W6.1 Section editor [B2, B3].** A page is a list of sections. Table `page_sections`: `id, page_id, type, position, data_json, is_visible, starts_at, ends_at, version`. Each type has a zod schema and one form. Types to start with: the sections of the landing page file, plus photo with text, text, product row, category row, video, countdown (only with a real end date), questions, map, button row, space.
  - Preview on phone and computer before publishing. Draft and live. History with "go back".
  - The rail stays the first section of the home page. It can be changed but not deleted by mistake.
  - Staff choose words, photos and order. Sizes, spaces and colours stay in the design. That keeps the page good-looking and fast.
  - A page with a missing photo, two H1 or a broken link shows a warning.
- **W6.2 Menus [B5].** Header, phone menu, footer. Drag to sort, one level below, link picker for products, categories, pages, posts.
- **W6.3 Look [B6].** Logo, icon, 5 colours, 4 fonts that are ready in the project. Refuse colours that are hard to read (contrast below 4.5 to 1). Live preview.
- **W6.4 Media library [B7].** Search, folders by month, alt text, "used on", replace, focus point. Warn before deleting a used file.
- **W6.5 Blog [B4].** Categories, tags, publish later, products inside a post. Comments off at first.
- **W6.6 Shop switch [B1].** Live, coming soon, or closed for orders ("we are back on…"). Staff still see everything.
- **W6.7 Google screen [B9, B10].** Titles, descriptions, share photo, redirects, list of broken links that people tried, page list for Google.
- **W6.8 Languages [B11].** English and Bangla. All fixed texts in files, all shop texts with a second box. Address `/bn/…`, language tags for Google. A missing text shows the English one.
- **W6.9 Words and contact [K11, X5].** Search box for every button and message text of the shop. Contact form with an inbox, spam limit and answer by email or WhatsApp.

*Done when:* the owner builds an Eid page with a banner, a product row, a video and questions, plans it for a date, and puts it in the menu, all from a phone.

### Phase W7. Reports, tools, connections

- **W7.1 Daily sums.** Tables `daily_sales`, `daily_product_sales`, `daily_customers`. Built at night and again when an old order changes. A check compares them with the orders and shouts when they differ.
- **W7.2 Reports [R2 to R6, T5].** Money, orders, products, variants, categories, coupons, tax, stock, customers, source. Same filter bar, compare with the time before, chart and table, own columns, CSV.
- **W7.3 The truth about COD.** Placed → confirmed → sent → delivered → refused → money received, by product, area, courier and source. An order counts as a sale only when it is delivered. WooCommerce does not have this, and here it matters most.
- **W7.4 Profit.** Sales less cost, delivery, fees, returns. Only for roles with the right.
- **W7.5 Status and tools [Z2, Z3, Z4].** One page with green and red lights: database, storage, jobs, backup, SMS credit, keys, version. A log screen with search. Buttons: empty the cache, count stock again, make photo sizes again, sign everybody out. Each explains what it does.
- **W7.6 Setup guide [Z1]** and **settings file [Z6]** (without keys and people).
- **W7.7 API and webhooks [I2, I3].** `/api/v1` for products, variants, categories, orders, refunds, customers, coupons, reviews, stock, settings. Paging, filters, limits, `docs/API_V1_REFERENCE.md` made from the schemas. Events: created, updated, deleted for order, product, customer and coupon, plus stock, return and payment. Signed, tried again by jobs.

### Phase W8. Staff rights, privacy, phone, counter, rare features

- **W8.1 Own roles [A3].** Tick boxes per right, copy a role, "see the admin as this role". The owner role cannot be changed or removed.
- **W8.2 Privacy [C8, C10, C11].** Erase on request while keeping what the accounts need, time limits per type, proof of consent, email check.
- **W8.3 Phone app [E7, H3].** The admin installs from the browser as an app. Push messages for new orders and payments, chosen by each staff member. Lists open without a network and say how old they are; changes need a network.
- **W8.4 Shop counter [H1, H2].** Big buttons, scan with the camera or a scanner, cash and mobile payment, change to give, receipt by print or SMS, refund, opening and closing of the cash box. Same stock as the website.
- **W8.5 Rare product types [P35 to P38].** Grouped, link to another site, virtual, downloads with limits. Module switches, off.
- **W8.6 Other rare things [Y8, Y9, B13, B14, I4, I5].** Module switches, off. The AI connection starts read-only and never sees keys or customer data unless the owner allows it.

### Phase W9. Proof and launch

- **W9.1** Load test of 4.2 on the test site. All lines pass.
- **W9.2** Restore test. Write down the time.
- **W9.3** Security check: rights on every admin route (a test that walks through all of them with every role), limits, private links, uploads, webhooks, keys, old packages. The security policy in `next.config.ts` is report-only today; switch it on after a week without wrong reports.
- **W9.4** The no-developer test of Section 9 with a real person. Watch, do not help. Fix what confused them.
- **W9.5** Ten test orders: each payment way, coupon, points, cancel, refund, exchange, outside Dhaka, a part delivery, a refused parcel, an order by hand. Compare every total by hand.
- **W9.6** `docs/ADMIN_GUIDE.md` in plain English with pictures, one page per job. `docs/RUNBOOK.md` with: deploy, go back, restore, site is down, SMS is down, courier is down, a key was stolen.
- **W9.7** Launch list, signed by the owner.

---

## 7. How the admin must feel

The user is a shop owner on a phone, not a developer.

1. **Menu in this order:** Today, Orders, Products, Customers, Marketing, Pages and design, Reports, Settings, Tools. "Inventory Ledger" → Stock. "CMS Pages" → Pages. "API, Webhooks & Flags" → Connections. "Coupons & Gift Cards" → Marketing.
2. One screen does one job. Rare fields sit behind "More".
3. Each setting says what it does, with an example, in one line. No code words, no ids, no JSON.
4. Taka and normal numbers only. Paisa never appear.
5. Errors stand next to the field and say how to fix it.
6. Undo is better than "Are you sure?". Ask only before something that cannot be undone.
7. Search on top finds orders, products, customers, pages and settings.
8. The address in the browser changes with each tab, filter and open order, so Back, refresh and shared links work.
9. Works at 360 px wide, with one hand, on a slow network. Nothing typed is ever lost.
10. Empty screens say what to do first.

---

## 8. New data

| Phase | Tables or columns |
|---|---|
| W0 | settings for limits and staff receivers; index on phone and date |
| W1 | `jobs`, `provider_settings`, `files`, `backups`; all tables in Postgres |
| W2 | `attributes`, `attribute_terms`, `product_options`, `variant_option_values`, `tags`, `product_tags`, `brands`, `product_links`, `search_words`; on products: `publish_at`, `deleted_at`, `min_quantity`, `max_quantity`, `purchase_note`, `visibility`; on variants: `sale_price_minor`, `cost_minor`, `barcode`, `weight_g`, sizes, `image_file_id`; on categories: `parent_id` |
| W3 | `customers`, `customer_notes`, `customer_tags`, `order_changes`, `pay_links`, `saved_views`, `shipment_items`; on orders: `source_first`, `source_last`, `channel`, `customer_id`, `deleted_at` |
| W4 | `delivery_areas`, `delivery_ways`, `pickup_places`, `fee_rules`, `checkout_fields`, `payment_rules`, `tax_classes`, `tax_rates`, `courier_statements`, `courier_statement_rows` |
| W5 | more coupon rules, `offers`, `automations`, `automation_sends` |
| W6 | `page_sections`, `page_versions`, `menus`, `menu_items`, `theme_settings`, `translations`, `broken_links`, `contact_messages`, post categories and tags |
| W7 | `daily_sales`, `daily_product_sales`, `daily_customers` |
| W8 | `roles`, `role_permissions`, `privacy_requests`, `push_devices`, `cash_sessions`, `downloads`, `download_logs` |

Names may change when the code has a better one. Tell the owner why.

---

## 9. The no-developer test

Give this list to the owner. No help, no terminal, no code. Each job must work on a phone.

| Area | Jobs |
|---|---|
| Products | Add a shirt with 3 colours and 4 sizes · Change all prices by 5% · Plan a sale for Friday · Hide a product · Count the stock · Import 50 products from a file · Make a category and put it in the menu · Add a size chart |
| Orders | Take a phone order · Change a size before packing · Confirm 10 COD orders at once · Print 10 labels · Book a courier · Take back a refused parcel · Give a part refund · Send the payment link again · Find an order by half a phone number |
| Buyers | Find who spent the most · Block a number · Answer a review · Delete a person's data |
| Selling | Make a coupon only for hoodies · Offer "2 pieces, delivery free" · Change the text of the delivery SMS and send a test · Send a message to people who asked for news |
| Delivery and money | Add a delivery area for Sylhet · Raise a fee · Switch bKash on · Change the SMS company's key · Match the courier's payment list |
| The site | Change the first photo and text of the home page · Move a section · Plan an Eid page · Write a post for next week · Change the logo and one colour · Close the shop for two days · Send an old address to a new one |
| Staff and safety | Add a packer who sees no prices · Remove a person who left · Make a backup · See why a message was not sent · See what the shop earned last month |

**Passed when** every job is done in under 10 minutes without a question. Write down each place where the person stopped or guessed. That is your next task list.

Also write one browser test for each job.

---

## 10. Tests

- **Money:** one table of 60 baskets with coupon, offer, points, gift card, tax, fee and delivery. The right totals are worked out by hand once and never changed to fit the code.
- **Many at once:** last pieces, same order twice, two staff on one order, coupon with one use left, gift card used twice, refund twice.
- **Jobs:** crash in the middle, company is down, slow company, same job twice.
- **Rights:** every admin route with every role and with no sign-in.
- **Old data:** each migration runs on a copy with 45,000 orders, in under 5 minutes, and the shop keeps working while it runs.
- **Speed:** the page goals of the landing page file, and the load test, before each big release.
- **Easy access:** axe on every shop page and admin screen; all jobs by keyboard.

---

## 11. Report after each task

1. What changed, in plain words, with phone and computer pictures.
2. Which row ids of Section 5 are now **Yes**. Change the table in this file.
3. Tests and numbers, before and after. Show failures too.
4. Data changes, and how to go back.
5. What did not match this file.
6. What you need from the owner.
7. Stop. Wait for "next task".

---

## 12. Questions for the owner and the client

| # | Question | Needed for |
|---|---|---|
| 1 | Is Postgres, storage and a paid host fine (about $40 to $70 a month)? Who pays, with which card? | W1 |
| 2 | Does the live site already have real orders? If yes, export them **today** (admin → Reports → orders CSV) | W1 |
| 3 | Domain name | W1 |
| 4 | Who gets a message for each new order: phone and email | W0 |
| 5 | Delivery areas and prices, with Sylhet | W0 |
| 6 | SMS company and email company | W1 |
| 7 | bKash, Nagad and SSLCommerz: merchant accounts or only a personal number? | W4 |
| 8 | Steadfast, Pathao or RedX: which accounts exist? | W4 |
| 9 | Is the shop registered for VAT? Rates from the accountant | W4 |
| 10 | Cost of each piece, and who may see it | W2 |
| 11 | How many staff, and what may each one see? | W3, W8 |
| 12 | Is there a real shop counter? | W8 |
| 13 | Which rare features are really wanted: downloads, grouped products, links to other sites, cheque? | W8 |
| 14 | Must the shop be in Bangla too? Who writes the texts? | W6 |

---

## 13. Start now

Paste this to your coding agent:

```text
Read drip4_woocommerce_upgrade_prompt.md from start to end, then AGENTS.md,
docs/DECISIONS.md and docs/PROGRESS.md.

Do only task W0.1. Work on a new branch called w0-1-limits.
Before you change anything, run npm run check and npm run test:e2e and tell me the result.
First write a test that shows the problem (many buyers, one shared limit), then fix it.
Report in the format of section 11 and stop.
```

For the next tasks say: `Do task W0.2 of drip4_woocommerce_upgrade_prompt.md on a new branch, then report and stop.`

---

## Appendix A. Database code that was tested

Tested on PostgreSQL 16 with the `postgres` driver on 31 Dec 2026, with small tables made for the test, not with the full DRIP 4 code. Turn it into Drizzle and your own names, and keep the tests.

| Test | Result |
|---|---|
| 300 buyers at once for the last 10 pieces | 10 orders, 290 "sold out", no other stock lost |
| The same order sent 20 times at once | 1 order saved |
| 2,000 messages, 8 job runners | 2,000 sent, none twice |
| A message that fails | waits 30 seconds, then tries again |
| 20 shoppers, 10 tries each, limit 5 | 100 allowed: 5 for each |
| Newest 50 orders out of 45,000 | under 2 ms, 19 KB |
| Search by part of a phone number | under 2 ms |
| Open COD orders of one phone | under 1 ms |

### A.1 Take stock and save the order in one step

```sql
-- inside ONE transaction, variants sorted by id
update product_variants
   set stock_quantity = stock_quantity - $quantity
 where id = $variant_id
   and (allow_backorder or stock_quantity >= $quantity)
returning id, stock_quantity;
-- no row back = sold out: throw, and the whole transaction is undone

insert into orders (..., idempotency_key) values (..., $key);
insert into order_items ...;
insert into stock_movements ...;
insert into jobs (kind, payload, unique_key)
values ('order.placed', $payload, 'order.placed:' || $order_id)
on conflict (unique_key) do nothing;
```

`orders.idempotency_key` is unique. When two equal requests arrive together, the second one fails on that key: catch exactly that error, read the first order and give it back. `allow_backorder` was not part of the test.

### A.2 Jobs

```sql
create table jobs (
  id bigserial primary key,
  kind text not null,
  payload jsonb not null default '{}',
  unique_key text unique,
  status text not null default 'waiting',   -- waiting, running, done, failed
  attempts int not null default 0,
  max_attempts int not null default 5,
  run_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index jobs_due on jobs (run_at) where status = 'waiting';

-- a runner takes work; two runners never get the same job
update jobs
   set status = 'running', attempts = attempts + 1, locked_until = now() + interval '2 minutes'
 where id in (
   select id from jobs
    where (status = 'waiting' and run_at <= now())
       or (status = 'running' and locked_until < now())   -- the runner before has died
    order by run_at
    limit 20
    for update skip locked)
returning id, kind, payload, attempts, max_attempts;
```

Worked: `status = 'done'`. Failed: back to `waiting` with `run_at = now() + 30 seconds × 2^(attempts − 1)`, or `failed` after the last try. Put no names, phones or keys into `last_error`.

### A.3 A limit for each shopper

```sql
insert into rate_limits as r (key, count, reset_at)
values ($key, 1, now() + $window)
on conflict (key) do update set
  count    = case when r.reset_at <= now() then 1 else r.count + 1 end,
  reset_at = case when r.reset_at <= now() then excluded.reset_at else r.reset_at end
returning count, reset_at;
-- allowed when count <= limit
```

### A.4 First indexes

```sql
create extension if not exists pg_trgm;
create index orders_created on orders (created_at desc, id desc);
create index orders_status_created on orders (status, created_at desc, id desc);
create index orders_phone on orders (customer_phone, created_at desc);
create index orders_open_cod on orders (customer_phone)
  where payment_method_code = 'cod' and status in ('on_hold', 'pending_payment', 'processing');
create index orders_search on orders
  using gin ((order_number || ' ' || customer_name || ' ' || customer_phone) gin_trgm_ops);
create index order_items_order on order_items (order_id);
```

Next page of a list: `where (created_at, id) < ($last_created_at, $last_id) order by created_at desc, id desc limit 50`.

---

## Appendix B. How the numbers were made

- A production build of `83c1bb8`, SQLite, one process, 2 processor cores; the test tool ran on the same machine. Your host will give other numbers. Compare before and after, not with mine.
- Pages: `autocannon`, 20 and 100 visitors at once, 12 seconds each.
- Orders: a script that adds a piece to the bag and orders with COD, each buyer with an own address and phone, up to 50 at once.
- One year: 45,000 copied orders over 365 days, 30,000 phone numbers.

| Today's code | New shop | After one year of orders |
|---|---|---|
| Orders a second, 10 buyers at once | 76 | 12 |
| Middle time of one order, 10 at once | 68 ms | 750 ms |
| Admin orders screen | | 5.3 s, 81.7 MB |
| Admin overview, reports, customers | | 0.45 to 0.67 s each |
| Bag opens while an export runs | | 549 ms |

| Page, 20 visitors at once | Answers a second |
|---|---|
| Home (ready-made) | 513 |
| Product | 63 |
| Shop | 73 |
| Search | 467 |
| Read the bag | 899 |

---

## Appendix C. Where to read in WooCommerce

All under `plugins/woocommerce/` of the WooCommerce repo.

| Topic | Read |
|---|---|
| Discount rules and their order | `includes/class-wc-discounts.php`, `includes/class-wc-coupon.php` |
| Totals, tax, rounding | `includes/class-wc-cart-totals.php`, `includes/class-wc-tax.php` |
| Delivery areas and ways | `includes/class-wc-shipping-zones.php`, `includes/shipping/` |
| Product types and variants | `includes/class-wc-product-variable.php`, `includes/admin/meta-boxes/views/` |
| Import and export | `includes/import/`, `includes/export/` |
| Orders and refunds | `includes/class-wc-order.php`, `includes/class-wc-order-refund.php` |
| Order list screen | `src/Internal/Admin/Orders/` |
| Parcels | `src/Admin/Features/Fulfillments/` |
| Back in stock | `src/Internal/StockNotifications/` |
| Wishlist, save for later | `src/Internal/ShopperLists/` |
| Review requests | `src/Internal/OrderReviews/` |
| Reports | `src/Admin/API/Reports/` |
| Emails | `includes/emails/` |
| Webhook events | `includes/class-wc-webhook.php` |
| Privacy | `includes/class-wc-privacy-erasers.php`, `includes/class-wc-privacy-exporters.php` |
| Status tools | `includes/rest-api/Controllers/Version2/class-wc-rest-system-status-tools-v2-controller.php` |

---

## Sources

- WooCommerce code: https://github.com/woocommerce/woocommerce (commit `05ec141`)
- DRIP 4 code: https://github.com/akramrafid/Drip-4 (commit `83c1bb8`)
- Vercel, fair use (free plan only for non-commercial use): https://vercel.com/docs/limits/fair-use-guidelines
- Vercel, function regions (default is Washington, D.C.): https://vercel.com/docs/functions/configuring-functions/region
- Vercel, timed jobs (Pro: every minute; Hobby: once a day): https://vercel.com/docs/cron-jobs/usage-and-pricing
- Vercel, Pro price: https://vercel.com/pricing
- Neon, regions: https://neon.com/docs/introduction/regions
- Neon, prices: https://neon.com/pricing
- Cloudflare R2, prices: https://developers.cloudflare.com/r2/pricing/
- Stripe in Bangladesh: https://www.worldfirst.com/sasia/blog/business-banking-insights/stripe-guide-south-asia/
