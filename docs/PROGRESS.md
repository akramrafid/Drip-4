# DRIP 4 — Build Progress Log

Branch: `phase-3-bangladesh-checkout` (branched from `phase-2-commerce-integrity`)
Last updated: 2026-12-29

## Starting Baseline (Task 0.1, commit `1b6b7f6`)

| Command | Result | Notes |
|---|---|---|
| `node -v` / `npm -v` | `v24.22.1` / `11.19.1` | Prompt section 4.1 notes Node 22; local environment is Node 24 LTS with `@types/node@^24.19.5` |
| `npm test` | Pass (`4/4` files, `18/18` tests) | 6.75s |
| `npm run lint` | Pass (`0` errors, `15` warnings) | All 15 warnings are `@next/next/no-img-element` |
| `npx next typegen` | Pass | Generated route types cleanly |
| `npx tsc --noEmit` | Pass (`0` errors) | |
| `npm run build` | Pass (`54/54` routes) | Compiled in 20.3s; 51 API route files verified |
| `npm run db:backup` | Pass | Created `backups/drip4-2026-12-29T09-15-35-597Z.db` |

## Completed Phases

### Phase 0 — Safe Starting Point (`phase-0-foundation`)
- **0.1** Verified and recorded baseline commands above.
- **0.2** Added `typecheck`, `test:e2e`, and `check` scripts plus `engines.node` (`>=22 <25`) in `package.json`, and added `.nvmrc` (`24`).
- **0.3** Added Playwright (`@playwright/test`) with `playwright.config.ts`, isolated temporary-DB production launcher `scripts/start-e2e-server.mjs`, and `e2e/storefront-flows.spec.ts` covering all 3 core flows across phone (`390×844`) and desktop (`1440×900`):
  1. Home → product → bag → checkout → COD order (+ assertion of zero Google Fonts requests)
  2. Staff login → open placed order → update status & fulfillment
  3. Guest order tracking in a fresh unauthenticated browser context
- **0.4** Added GitHub Actions workflow `.github/workflows/ci.yml` running `npm run check` and `npm run test:e2e` on pushes and PRs with fake CI test env values.
- **0.5** Replaced `next/font/google` in `app/layout.tsx` with self-hosted `geist` (`GeistSans`, `GeistMono` preserving `--font-geist-sans` and `--font-geist-mono`) and `@fontsource-variable/noto-sans-bengali` as the fallback font in `app/globals.css` so `৳` (`U+09F3`) and Bangla glyphs render consistently with zero Google Fonts calls.
- **0.6** Replaced starter `README.md` with project documentation reflecting VPS hosting (Decision D1); deleted the 5 unused starter SVGs (`public/next.svg`, `vercel.svg`, `window.svg`, `globe.svg`, `file.svg`). Left `Assets/` (19 files matching `public/lookbook/`) untouched pending owner approval.
- **0.7** Created `docs/PROGRESS.md` and `docs/DECISIONS.md` (with D1–D9 copied from Section 5 plus Phase 0 decisions D10–D13).

### Phase 1 — Safety, Privacy and Files (`phase-1-security`)
- **Pre-migration DB backup:** `backups/drip4-2026-12-29T09-28-38-389Z.db`; additive Drizzle migration `db/migrations/0002_empty_hammerhead.sql` (`users.must_change_password`, `users.failed_logins`, `users.locked_until`, `rate_limits`, `product_media.width/height`, `notification_logs.variables_json`).
- **1.1** Stopped automatic runtime seeding in production (`ensureSeededOnce()` is a production no-op); removed default seeded owner unless explicit `SEED_OWNER_EMAIL`/`SEED_OWNER_PASSWORD` (12+ chars, old default forbidden) are supplied; added `npm run admin:create` (`scripts/admin-create.ts`), first-login password change API (`/api/auth/change-password`) & forced UI gate in `components/admin/admin-shell.tsx`; removed pre-filled admin email and default password references from docs and `.env.example`.
- **1.2** Added Zod runtime environment validation (`lib/env.ts`) invoked via `instrumentation.ts` (`register()` on Node.js runtime, skipping `next build` phase); rejected weak/short/example `AUTH_SECRET` and localhost/non-HTTPS `NEXT_PUBLIC_SITE_URL` in production (allowing `APP_ENV=test` for local E2E); removed all hardcoded secret fallbacks across auth, API keys, and payment webhooks.
- **1.3** Hardened staff RBAC (`lib/domain/staff-service.ts`, `app/api/admin/staff/route.ts`): only owners can create/modify/promote/remove owners; blocked self-role change and self-deactivation; protected last active owner; revoked all active sessions whenever role, password, or active state changes.
- **1.4** Redacted sensitive notification events (`password_reset`, codes/tokens) before writing `notification_logs` (dev-only server console logging) and persisted `variables_json` for non-sensitive notifications so `retryNotificationLog()` rebuilds messages from templates instead of truncated previews.
- **1.5** Projected public review queries (`lib/domain/reviews-service.ts`) to omit `authorEmail`/`userId` and updated product detail review summary copy (`from N review(s)`).
- **1.6** Permission-gated `GET /api/admin/overview` (`lib/domain/overview-service.ts`) by `reports:read`, `orders:read`, `customers:read`, `inventory:read`, `reviews:moderate`, `settings:read`, and `audit:read`; updated `components/admin/overview-panel.tsx` and `components/admin/admin-shell.tsx` to hide unauthorized cards/badges.
- **1.7** Switched `getClientIp()` to trust proxy headers only when `TRUST_PROXY=true` (using proxy-appended rightmost entry); moved rate limits to SQLite (`rate_limits`); added progressive per-account lockout after 5 failed password or TOTP tries; rate-limited `/api/cart`, `/api/checkout/quote`, `/api/checkout/reserve`, and `/api/auth/mfa`.
- **1.8** Added `serializeJsonLd()` (`lib/seo/json-ld.ts`) escaping `<` to `\u003c` and wired it in `app/products/[slug]/page.tsx`.
- **1.9** Added `sharp` image processing (`lib/media/upload.ts`, `app/api/admin/upload/route.ts`) saving auto-rotated, <=2000px EXIF-stripped WebP images with dimensions to `UPLOAD_DIR` (`./data/uploads`) and serving them safely via `app/media/[...path]/route.ts` with path-traversal protection and immutable caching.
- **1.10** Mapped SQLite constraint errors in `handleApiError()` (`lib/http/request.ts`) to plain-English HTTP 409 responses and unknown errors to generic HTTP 500 responses with an 8-hex `errorId` logged server-side only.
- **1.11** Enforced typed store setting allowlists (`lib/domain/store-settings.ts`) on `PATCH /api/admin/settings` and returned public allowlisted settings via `getPublicStoreSettings()` on `GET /api/products`.
- **1.12** Added Bangladesh phone normalization and masking (`lib/domain/phone.ts`); updated guest order tracking (`trackOrderByNumberAndPhone()`) to compare full normalized numbers and return minimized masked tracking data without street addresses or emails.
- **1.13** Hardened outbound webhooks (`lib/domain/integrations-service.ts`, `app/api/admin/integrations/route.ts`): HTTPS-only, DNS-checked blocking of localhost/private/link-local IPv4 & IPv6 ranges, disabled redirects (`redirect: "manual"` + 3xx rejection), 5s timeout.
- **1.14** Added global security headers (`Content-Security-Policy-Report-Only`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, conditional HSTS) and `Cache-Control: no-store` on `/admin`, `/account`, `/api/admin`, `/api/account`, `/api/auth` in `next.config.ts`; enforced production TOTP requirement for `owner` and `admin` roles with in-app setup gate.
- **Verification:** `npm run check` passed (`0` lint errors, `0` type errors, `32/32` Vitest tests across `5` files, `56/56` built routes); `npm run test:e2e` passed (`6/6` mobile + desktop flows including security headers, zero CSP violations, runtime upload + `/media` + `/_next/image` + traversal 404, old default 401, and minimized guest tracking).

### Phase 2 — Money, Stock and Order Rules (`phase-2-commerce-integrity`)
- **Pre-migration DB backup:** `backups/drip4-2026-12-29T09-47-34-729Z.db`; additive migration `db/migrations/0003_messy_xorn.sql` (`orders.gift_card_refunded_minor`, `loyalty_points_pending`, `loyalty_points_awarded_at`, `benefits_reversed_at`, `delivered_at`, `exchange_of_order_id`, unique `(payment_method_code, payment_reference)` index; `refunds.cash_amount_minor/gift_card_amount_minor/gift_card_code`; `return_requests.restocked_at/exchange_order_id`; `shipments.needs_checking`; data migration stripping `৳...` price tags from `products.details_json`).
- **2.1** Added idempotent `reverseOrderBenefitsWithinTx()` (`lib/domain/order-benefits.ts`) restoring un-refunded gift card money, coupon redemption/usageCount, redeemed points, and awarded points on cancel, full refund, failed payment, and expired unpaid online orders.
- **2.2** Delayed loyalty point awarding (`maybeAwardOrderLoyaltyPointsWithinTx()`) until an order is both delivered/completed and paid; displayed pending earned points message on checkout receipt.
- **2.3** Upgraded `recordOrderRefund()` to split/refund both cash and gift-card tenders across cash-only, gift-card-only, and mixed orders while restoring gift card balances atomically.
- **2.4** Enforced full return & exchange workflow (`requested → approved → received → refunded | exchanged | rejected`): requires delivered order, strict return window counted from `deliveredAt`, immediate idempotent restock on `received` even with ৳0 refund, ৳0 linked exchange replacement order deducting replacement size stock, and item/qty/size picker in `components/account-client.tsx` + `components/admin/returns-panel.tsx`.
- **2.5** Tied checkout quotes in `components/checkout-client.tsx` to a deterministic bag+zone+codes signature with automatic re-quoting, submit locking while stale, and server-side HTTP 409 `TOTAL_MISMATCH` guard via `expectedTotalMinor` in `POST /api/checkout`.
- **2.6** Implemented strict order workflow state machine (`lib/domain/order-state.ts`) enforcing every transition rule from Section 6 Task 2.6, owner/admin-only re-open with atomic stock re-deduction, and immutable terminal `refunded` state.
- **2.7** Restored stock and reversed benefits on failed online payment webhooks (`lib/adapters/payments/index.ts`) and added `cancelExpiredUnpaidOrders()` using configurable `unpaid_order_expiry_minutes` (default 30).
- **2.8** Hardened courier dispatch (`lib/adapters/couriers/index.ts`): blocked sandbox in production, made non-prod sandbox return non-mutating previews without messaging buyers, blocked shipping cancelled or unverified prepaid orders, enforced single active parcel per order, and flagged missing live tracking numbers as `"Needs checking"` (`needsChecking: true`).
- **2.9** Normalized payment TrxIDs (trimmed, whitespace stripped, uppercased) and enforced per-provider uniqueness with `"This TrxID was already used."`.
- **2.10** Upgraded `generateOrderNumber()` to 6 look-alike-free characters (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`) with Dhaka calendar dates and up to 5 collision retries.
- **2.11** Added `Asia/Dhaka` date helpers (`lib/domain/dates.ts`) and applied them across order numbers, analytics reports, admin overview charts, sale schedules, and coupon dates.
- **2.12** Added authoritative `isOnSale` and `compareAtPriceMinor` via `resolveProductPricing()` so crossed-out sale prices appear only while a sale is actively running.
- **2.13** Stripped hardcoded price tags from `lib/catalog.ts`, `hydrateProducts()`, and existing DB rows via `0003_messy_xorn.sql`.
- **2.14** Preserved existing shipping zone `areasJson` and `instructions` when omitted on `PATCH /api/admin/settings` and exposed both fields in `components/admin/settings-panel.tsx`.
- **2.15** Changed product deletion to archive by default (`status = "archived"`, `showOnRail = false`, preserving history) and allowed permanent deletion only for never-ordered drafts.
- **2.16** Fixed first-order coupon check to ignore cancelled/failed orders, switched `GET /api/cart` to lazy reads + `cleanupStaleGuestCarts()`, replaced `statusToneFor()` with an exact-match map, and split `listPublishedFooterPages()` from `listAllPublishedCmsPages()` (used by `app/sitemap.ts`).
- **Verification:** `npm run check` passed (`0` lint errors, `0` type errors, `47/47` Vitest tests across `6` files, production build green); `npm run test:e2e` passed (`8/8` mobile + desktop flows including Task 2.5 live quote update from ৳1,850 to ৳3,550, strict 4-step order transitions, and Task 2.14 settings preservation).

### Phase 3 — Checkout, Payment and Delivery for Bangladesh (`phase-3-bangladesh-checkout`)
- **Pre-migration DB backup:** `backups/drip4-2026-12-29T10-04-45-888Z.db`; additive migration `db/migrations/0004_eager_sauron.sql` (`blocked_phones`, `payment_sessions`, `orders.payment_sender_last4/access_key_hash/cod_confirmed_at/cod_confirmed_by/cod_otp_hash/cod_otp_expires_at/needs_refund_review`, `payment_methods.account_type`, `notification_logs.next_retry_at`, plus idempotent cleanup disabling any manual MFS row with placeholder setup text).
- **3.1** Enforced canonical Bangladesh mobile validation (`^01[3-9]\d{8}$`, Bangla digits, `+880`/`880`, spaces/dashes) in `lib/domain/phone.ts`, checkout, registration, saved addresses, SMS, and courier adapters.
- **3.2** Bundled `nuhil/bangladesh-geocode` locally in `lib/data/bangladesh-geocode/` (8 divisions, 64 districts, 497 upazilas, 19 Dhaka North & South City thanas + `ATTRIBUTION.md`) with 50+ common Dhaka neighborhood aliases (`lib/domain/bangladesh-locations.ts`); built searchable English/Bangla District & Area pickers + separate Home delivery vs Studio pickup choice in `components/checkout-client.tsx`; enforced server-authoritative zone pricing in `quoteCheckout()` and `placeOrder()`.
- **3.3** Made `customerEmail` optional across checkout, quotes, manual orders, and lifecycle notifications; required email only for SSLCommerz.
- **3.4** Prevented unconfigured manual bKash/Nagad/Bank methods from appearing or being enabled without a real number and `accountType` (`payment` / `send_money`); added Copy button, Payment/Send Money label, exact amount, reference, 4 numbered steps, TrxID + sending last-4 inputs on checkout; added `"Payments to check"` queue filter and Approve/Reject actions (`POST /api/admin/orders/[id]/verify-payment`) messaging buyers in both cases.
- **3.5** Implemented official SSLCommerz v4 hosted session initiation (`lib/adapters/payments/sslcommerz.ts`), form-POST IPN validation against SSLCommerz Order Validation API (`/api/payments/sslcommerz/ipn`), cross-site POST 303 redirect callback (`/api/payments/sslcommerz/callback`), `risk_level=1` manual review hold, duplicate IPN idempotency, late payment on cancelled orders flagged `"Refund needed"` without reopening, and removed obsolete custom `/api/webhooks/payments/[provider]` route.
- **3.6** Implemented official bKash Tokenized Checkout adapter (`lib/adapters/payments/bkash.ts`) with grant/create/execute and automatic status query on execute timeout; removed misleading ready badges for unconfigured bKash/Nagad APIs in `components/admin/integrations-panel.tsx`.
- **3.7** Added COD risk & confirmation service (`lib/domain/cod-service.ts`): new COD orders start in `on_hold` (`Waiting`) and cannot be packed or shipped until confirmed via 1-tap staff button (`POST /api/admin/orders/[id]/confirm-cod`) or shopper 6-digit SMS OTP (`POST /api/orders/[orderNumber]/confirm-cod`); added phone delivery history (`delivered/cancelled/refused/openCod`), blocked phones CRUD (`/api/admin/blocked-phones`) with polite support-phone rejection message, and open COD limit enforcement.
- **3.8** Added Steadfast status polling (`/status_by_invoice/{invoice}` via `checkSteadfastStatus` & `/api/admin/orders/[id]/courier/status`) and Bearer-verified Steadfast webhook (`/api/webhooks/steadfast`), syncing `deliveredAt` and `fulfillmentStatus = "delivered"` without falsely marking COD orders paid.
- **3.9** Added real private confirmation page (`/orders/[orderNumber]?key=...`) backed by constant-time SHA-256 `accessKeyHash`, true HTTP 404 via `proxy.ts` for missing/wrong keys, `noindex/nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, COD SMS OTP self-confirmation, and guest return/exchange requests (`POST /api/orders/[orderNumber]/return`).
- **3.10** Added GSM-7 (`Tk`) SMS templates and matching emails across all 8 order lifecycle steps, automatic 3-attempt retry scheduling (`retryFailedNotifications`), and live GSM-7 (160) vs Unicode/Bangla (70) length warnings in `components/admin/notifications-panel.tsx`.
- **Verification:** `npm run check` passed (`0` lint errors, `0` type errors, `57/57` Vitest tests across `7` files, `60/60` built routes); `npm run test:e2e` passed (`10/10` mobile + desktop flows including no-email COD checkout -> private order confirmation reload & wrong-key 404, 1-tap COD confirm, guest exchange from private link, Chattogram/Dhaka auto-pricing + bag quote live update, and manual bKash Approve & Reject).

## Open / Pending Decisions from Owner
- Confirm whether the 19 duplicate files in `Assets/` may be deleted (Task 0.6).
- Collect client facts from Section 3 (rows 1–23; launch-critical: 1, 2, 3, 4 if used, 9, 12, 18, 19).

## Next Step
- **Phase 4 — The Pages Shoppers See** (Layouts 1–9, parts 4A–4E).
