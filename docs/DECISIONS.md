# DRIP 4 — Architecture & Product Decisions

## Baseline Decisions (from Master Build Prompt, Section 5)

| # | Decision | Reason | Date |
|---|---|---|---|
| D1 | Host on one small server (VPS) with a permanent disk and HTTPS. Run one Node process. | The app writes a SQLite file and image files to disk. A host with no permanent disk, such as Vercel functions, would lose them. If the owner wants Vercel, stop and plan a move to Postgres and object storage first. | 2026-12-29 |
| D2 | Category pages live at `/shop/full-sleeves`, `/shop/hoodies`, `/shop/knitwear`. Product pages stay at `/products/[slug]`. | Each category needs its own page to rank. Each product must have only one URL. | 2026-12-29 |
| D3 | Each colour stays its own product and page. Link them with colour buttons. | They already have their own photos, stock and URL. | 2026-12-29 |
| D4 | Guest checkout is the main path. Phone is the main key. Email is optional. | Faster on a phone, and couriers work by phone number. | 2026-12-29 |
| D5 | Payment order: COD, then manual bKash and Nagad, then SSLCommerz after its sandbox tests pass. | The store can open with what already works. | 2026-12-29 |
| D6 | The rail stays first on the home page. Normal HTML sections go under it. | Keeps the brand feel and gives Google and shoppers something to read and click. | 2026-12-29 |
| D7 | No size is chosen when a product page opens. | A wrong default size leads to exchanges and refused parcels. | 2026-12-29 |
| D8 | The bag stays a drawer. Add a real `/cart` page that uses the same component. | Needed for reminder links and for people who refresh. | 2026-12-29 |
| D9 | New and changed shopper text goes in `lib/copy/`. | Makes Bangla possible later. | 2026-12-29 |

## Phase 0 Engineering Decisions

| # | Decision | Reason | Date |
|---|---|---|---|
| D10 | Pin `.nvmrc` to `24` and set `package.json` `engines.node` to `>=22 <25`. | The local development machine runs Node `v24.22.1` and `package.json` already uses `@types/node@^24.19.5`, while the prompt baseline was tested on Node 22. Allowing `>=22 <25` supports both LTS lines without blocking Node 22 hosts, while keeping local and CI aligned on Node 24. | 2026-12-29 |
| D11 | Self-host Geist via `geist` (`geist/font/sans`, `geist/font/mono`) and Bangla/৳ via `@fontsource-variable/noto-sans-bengali`. | Eliminates Google Fonts network dependency at build time and runtime, preserves `--font-geist-sans` and `--font-geist-mono` variable names, and provides a single variable `.woff2` covering Bengali script + `৳` (`U+09F3`) with `unicode-range` subsetting so Latin glyphs stay on Geist. | 2026-12-29 |
| D12 | Keep Playwright E2E tests in `e2e/` and launch production `next start` via `scripts/start-e2e-server.mjs` against a fresh `os.tmpdir()` SQLite file. | Keeps Playwright tests separate from Vitest (`tests/**/*.test.ts`), guarantees E2E never reads or mutates `./data/drip4.db`, explicitly seeds the temp DB ahead of Phase 1 auto-seed removal, and runs identically on Windows and Linux CI. | 2026-12-29 |
| D13 | Retain `Assets/` untouched pending owner confirmation; remove the 5 unused `create-next-app` SVGs from `public/`. | Verified zero references to `next.svg`, `vercel.svg`, `window.svg`, `globe.svg`, and `file.svg`. Prompt task 0.6 explicitly requires asking the owner before deleting `Assets/` (19 files matching `public/lookbook/`). | 2026-12-29 |

## Upgrade Decisions (from `drip4_woocommerce_upgrade_prompt.md`, Section 4.3)

| # | Decision | Reason | Date |
|---|---|---|---|
| D20 | Limits count each shopper, not the whole shop. A shopper is a random id in a signed cookie; phone number, email and account have their own counts; a network address has only a high ceiling. | Problem 2 of that file: without `TRUST_PROXY` all shoppers had one count, so 50 buyers in one minute placed 15 orders and 35 were refused. Phone companies put many customers behind one address, so the address alone cannot tell shoppers apart. | 2027-01-01 |
| D25 | At most 30 wrong two-step codes for one account in 24 hours, counted from the first wrong one, on top of the wait after 5 wrong tries. A password reset does not clear this count; `npm run admin:create` does, for owners only, because it makes the account an owner. | The fixed 15-minute wait of D20 allows 480 tries a day, before it was about 28. A thief who can read the mailbox could ask for reset links for ever and get new tries each time. | 2027-01-01 |

D14 to D19 and D21 to D24 are not written here yet: D14 (Postgres) waits for the owner's answer to question 1 in Section 12 of that file.
