# DRIP 4 — Deployment, Backup, Integrations & Rollback Runbook

## 1. Environment Variables
Copy `.env.example` to `.env.local` (never commit `.env.local`):
- **Core**: `DATABASE_PATH`, `AUTH_SECRET` (32+ char random string), `NEXT_PUBLIC_SITE_URL` (on Vercel you may leave it out: links in messages then use the address of the project), `TRUST_PROXY` (see "Shopper addresses" below), `SEED_OWNER_EMAIL`, `SEED_OWNER_PASSWORD`.
- **Payments (Optional)**: `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWD`, `SSLCOMMERZ_SANDBOX`, `SSLCOMMERZ_WEBHOOK_SECRET`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `NAGAD_MERCHANT_ID`.
- **Notifications (Optional)**: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN`. When unset, notifications run in **Local Preview Log** mode inside `notification_logs`.
- **Bangladesh Couriers (Optional)**: `STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY`, `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `REDX_API_TOKEN`. When unset, courier dispatch runs in clearly labeled **Sandbox Mode** (`[SANDBOX SIMULATION]`) and rejects explicit `mode: "live"` requests with HTTP `503`.

### Shopper addresses
The limits also have a ceiling per internet connection (settings screen → **Limits per Shopper** → **More**). For that the shop must see each shopper's network address. It believes only the header that your own host writes, because any visitor can send a false one.

| Where the shop runs | What to do |
|---|---|
| Own server behind Caddy or Nginx | Set `TRUST_PROXY=true` and restart. The shop reads the **last** address in `X-Forwarded-For`: the one your proxy adds. |
| Vercel | Nothing: the shop notices Vercel and reads `x-vercel-forwarded-for`, which Vercel writes itself. `TRUST_PROXY=true` does no harm there and gives the same address. |
| No proxy, or not sure | Leave `TRUST_PROXY=false`. The limits per shopper still work, but all shoppers together share the ceilings, so one person can use them up for everybody (for example 100 sign-ups an hour). Put a proxy in front before the shop opens. |

- Caddy adds the address by itself. Nginx needs this line in the `location` block. Without it, a visitor's false header goes straight through: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`
- Nobody may reach the Node port from outside, or they can go around the proxy. Start it with `npx next start -H 127.0.0.1`.
- Only one proxy is supported. With a second one in front, such as Cloudflare, the shop sees the address of that proxy, and many shoppers look like one connection. Keep the ceilings high then.
- To check: save something in the admin, then look at `ip_address` in the newest row of the table `audit_logs`. It must be your own public address, not `direct` or `127.0.0.1`.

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
- Limits (`lib/http/rate-limit.ts`) count a visitor (random id in the signed, httpOnly cookie `drip4_visitor`), a phone number, an email or an account, with a ceiling per network address. The numbers are on the settings screen (`lib/domain/limit-settings.ts` holds the standard ones). The counters keep only keyed hashes, no phone numbers, emails or addresses.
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
