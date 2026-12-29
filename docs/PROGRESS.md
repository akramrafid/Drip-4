# DRIP 4 — Build Progress Log

Branch: `phase-0-foundation` (branched from `main` at `1b6b7f6`)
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

## Open / Pending Decisions from Owner
- Confirm whether the 19 duplicate files in `Assets/` may be deleted (Task 0.6).
- Collect client facts from Section 3 of the master build prompt (rows 1–23; launch-critical: 1, 2, 3, 4 if used, 9, 12, 18, 19).
- **Security reminder ahead of Phase 1:** If any copy of DRIP 4 is currently online, change the default `admin@drip4.store` / `ChangeMe123!` password immediately and keep `drip4_master_build_prompt.md` out of public Git until Phase 1 is live.

## Next Step
- **Phase 1 — Safety, Privacy and Files** (start with Task 1.1: remove production auto-seeding and default owner password, add `npm run admin:create`, force password change on first login, and remove pre-filled email from the admin login form).
