# DRIP 4 — Deployment, Backup, Integrations & Rollback Runbook

## 1. Environment Variables
Copy `.env.example` to `.env.local` (never commit `.env.local`):
- **Core**: `DATABASE_PATH`, `AUTH_SECRET` (32+ char random string), `NEXT_PUBLIC_SITE_URL`, `SEED_OWNER_EMAIL`, `SEED_OWNER_PASSWORD`.
- **Payments (Optional)**: `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWD`, `SSLCOMMERZ_SANDBOX`, `SSLCOMMERZ_WEBHOOK_SECRET`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `NAGAD_MERCHANT_ID`.
- **Notifications (Optional)**: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN`. When unset, notifications run in **Local Preview Log** mode inside `notification_logs`.
- **Bangladesh Couriers (Optional)**: `STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY`, `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `REDX_API_TOKEN`. When unset, courier dispatch runs in clearly labeled **Sandbox Mode** (`[SANDBOX SIMULATION]`) and rejects explicit `mode: "live"` requests with HTTP `503`.

## 2. Database Migrations, Seeding & Backups
```powershell
npm run db:backup    # Create a live online SQLite backup in ./backups/
npm run db:generate  # Generate reversible Drizzle SQL migration after schema changes
npm run db:seed      # Apply migrations and idempotently seed base catalog/CMS/templates/flags
```

### Rollback Procedure
1. Always take `npm run db:backup` before deploying a migration.
2. Code rollback: `git checkout v0.1.0-storefront-baseline` (or previous release tag) and run `npm run build`.
3. Database rollback: stop Next.js, restore `backups/drip4-<timestamp>.db` over `data/drip4.db` (delete `-wal` / `-shm` sidecars), and restart.

## 3. SEO & Cache Safety (`cacheComponents: true`)
- Dynamic commerce pages and API routes call `await connection()` from `"next/server"` so prices, stock balances, carts, and customer PII are never statically cached.
- `/sitemap.xml` (`app/sitemap.ts`) and `/robots.txt` (`app/robots.ts`) expose all published products & CMS pages while disallowing `/admin`, `/api/`, `/account`, and `/checkout`.
- `/products/[slug]` emits dynamic `generateMetadata` + `schema.org/Product` JSON-LD (including `Offer` and `AggregateRating`).

## 4. Security Architecture
- Password hashing: salted Node `crypto.scryptSync` + constant-time verification.
- Optional RFC 6238 TOTP MFA (`lib/domain/totp.ts`) on any user/admin account.
- Password reset tokens: 30-minute one-time HMAC-hashed tokens revoking existing sessions on use.
- Inbound payment webhooks (`POST /api/webhooks/payments/[provider]`) and outbound partner webhooks both enforce HMAC-SHA256 signatures with constant-time comparison and replay/idempotency protection.
- Partner REST API (`/api/v1/*`) uses scoped SHA-256 hashed Bearer keys (`docs/API_V1_REFERENCE.md`).

## 5. Verification Commands
```powershell
npm test           # Run full Phase 1 + Phase 2 + Phase 3 Vitest suites
npx tsc --noEmit   # Strict TypeScript check
npm run lint       # ESLint check
npm run build      # Full Next.js 16 Turbopack production build
```
