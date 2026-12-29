# DRIP 4 — Build Progress Log

Branch: `phase-1-security` (branched from `phase-0-foundation`)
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

## Open / Pending Decisions from Owner
- Confirm whether the 19 duplicate files in `Assets/` may be deleted (Task 0.6).
- Collect client facts from Section 3 (rows 1–23; launch-critical: 1, 2, 3, 4 if used, 9, 12, 18, 19).

## Next Step
- **Phase 2 — Money, Stock and Order Rules** (tasks 2.1–2.16).
