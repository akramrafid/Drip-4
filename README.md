# DRIP 4

DRIP 4 is a Dhaka-based streetwear storefront and store operations platform built with Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, Drizzle ORM, and SQLite (`better-sqlite3`).

## What is included

- **Storefront:** Interactive 3D clothing rail homepage, full catalog (`/shop`), garment detail pages (`/products/[slug]`) with lookbook photos, slide-over shopping bag, guest and account checkout (`/checkout`), guest order tracking (`/orders/track`), customer account portal (`/account`), and admin-managed CMS pages (`/pages/[slug]`).
- **Commerce engine:** Integer minor-unit (paisa, `BDT × 100`) server-authoritative pricing, transactional stock ledger, 15-minute checkout stock holds, coupons, gift cards, loyalty points, returns/exchanges, and partial/full refunds.
- **Admin studio (`/admin`):** 14 operational tabs with Daylight and Obsidian themes, 5 RBAC staff roles, audit log, optional TOTP MFA, CSV import/export, analytics reports, notification logs, partner REST API v1 (`/api/v1/*`), signed outbound webhooks, and runtime feature flags.

## Requirements

- Node.js 22 or 24 (`.nvmrc` pins `24`; `engines.node` supports `>=22 <25`)
- npm 10+

## Quick start (local development)

```bash
npm ci
cp .env.example .env.local
npm run db:seed
npm run dev
```

Open `http://localhost:3000` for the storefront and `http://localhost:3000/admin` for the admin console.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local Next.js dev server |
| `npm run build` | Create a production build (self-hosted fonts, no Google Fonts call) |
| `npm start` | Start the production server after `npm run build` |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate Next.js route types and run `tsc --noEmit` |
| `npm test` | Run Vitest unit and domain tests |
| `npm run test:e2e` | Run Playwright browser tests (phone `390×844` and desktop `1440×900`) against a production build with a temporary SQLite database |
| `npm run check` | Run `lint`, `typecheck`, `test`, and `build` in sequence |
| `npm run db:backup` | Create a live online SQLite backup in `./backups/` |
| `npm run db:generate` | Generate a Drizzle SQL migration after editing `db/schema.ts` |
| `npm run db:seed` | Run database migrations and seed initial store data |

## Hosting & deployment

DRIP 4 writes its SQLite database (`DATABASE_PATH`, default `./data/drip4.db`) and uploaded media to local disk. Deploy on a **single Linux VPS with a persistent disk**, one Node.js process (e.g. `systemd`), and a reverse proxy (Caddy or Nginx) terminating HTTPS. Behind that proxy set `TRUST_PROXY=true` (see "Shopper addresses" in the runbook).

Do **not** deploy directly to stateless serverless platforms (such as Vercel Functions) without first migrating the database to managed Postgres and uploads to object storage.

See also:
- [docs/RUNBOOK.md](docs/RUNBOOK.md) — deployment, environment variables, backups, and rollback
- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) — day-to-day store operations guide
- [docs/API_V1_REFERENCE.md](docs/API_V1_REFERENCE.md) — partner REST API v1 reference
- [docs/DECISIONS.md](docs/DECISIONS.md) — architecture and product decisions
- [docs/PROGRESS.md](docs/PROGRESS.md) — build status and phase log
