# DRIP 4 — Complete Store Admin User Guide (Phases 0–3)

Operate your entire DRIP 4 e-commerce store day to day from **`/admin`** without editing code.

## 1. Signing In & Optional Two-Factor Authentication (TOTP MFA)
- Open `/admin` and sign in with your owner credentials:
  - Default seeded owner email: `admin@drip4.store`
  - Default seeded password: `ChangeMe123!` (change before launch via **Staff & Audit** or password reset).
- **Enable 2FA / TOTP MFA**: Visit `/account` → **Security & Privacy** → **Set up TOTP MFA** to link Google Authenticator, 1Password, or Authy. Once enabled, `/admin` will require a 6-digit authenticator code on sign-in.

## 2. Products, Variants, Scheduled Sales & Bulk CSV (`Products & CSV`)
- Create or edit products with Regular Price, Sale Price, **Scheduled Sale Start / End** dates, **SEO Meta Title & Description**, **Show on homepage rail** toggle, cutouts (`Front/Back/Side`), Lookbook photos, and per-size SKUs/stock.
- Click **Export CSV** to download your entire variant catalog, edit stock counts or prices in Excel/Sheets, and click **Import CSV** to update inventory or create new SKUs transactionally with full stock ledger audit entries.

## 3. Inventory, Low-Stock Alerts & Checkout Holds (`Inventory`)
- Filter by **Low stock alerts only** and apply atomic `+N` / `-N` adjustments with reasons.
- View **Active Checkout Stock Holds** showing variants temporarily reserved by active shoppers during checkout (automatically released after the configured TTL).
- Every stock mutation is recorded chronologically in **Recent Stock Movements**.

## 4. Orders, Partial Refunds & Bangladesh Courier Dispatch (`Orders`)
- Click any order row to open the Order Workbench:
  - **Status & Payment Verification**: Verify manual bKash/Nagad/Bank `TrxID` references and transition status cleanly.
  - **Bangladesh Courier Adapter Dispatch**: Choose **Steadfast**, **Pathao**, **RedX**, or **Manual Courier** and select Auto, Sandbox Simulation, or Live API mode. Dispatched shipments appear immediately on `/orders/track` and trigger a customer email notification.
  - **Partial / Full Refund Ledger**: Record partial or full BDT refunds with reasons and optional automatic stock restoration; payment status updates cleanly to `partially_refunded` or `refunded`.
  - **Invoice / Packing Slip**: Click **Invoice / Slip** to print an order record with immutable historical price snapshots.

## 5. Returns & Exchanges (`Returns & Refunds`)
- Customers submit self-service size-exchange or return requests from `/account`.
- Review pending requests, set status (`approved`, `received`, `refunded`, `rejected`), enter a customer-facing resolution note, and optionally issue a refund + restore stock in one step.

## 6. Coupons, Promotions & Gift Cards (`Coupons & Gift Cards`)
- Create **Percentage**, **Fixed Cart (৳)**, or **Free Shipping** coupons with minimum spend, max discount cap, total usage limit, per-customer limit, first-purchase-only rules, and expiration dates.
- Issue **Gift Cards / Store Credit (`D4GC-XXXX-XXXX`)** with atomic balance tracking and checkout tender redemption.
- Deterministic stacking priority at checkout: `1) Coupon → 2) Loyalty Points → 3) Gift Card`.

## 7. Analytics & Financial Reports (`Reports & Analytics`)
- Pick any date range to inspect real **Gross Sales**, **Discounts**, **Refunds**, **Net Revenue**, **Paid Revenue**, **AOV**, **Repeat Buyer Count**, **Daily Revenue Bar Chart**, **Top Products**, **Category Breakdown**, **Coupon Impact**, and **Payment Method Breakdown**.
- Download date-filtered **Orders CSV** or full **Catalog CSV** in one click.

## 8. Reviews Moderation & CMS Pages (`Reviews`, `CMS Pages`)
- **Reviews**: Approve or reject customer reviews (with automatic **Verified Buyer** detection) and post public DRIP 4 studio replies.
- **CMS Pages**: Publish or edit `/pages/about`, `/pages/shipping-returns`, `/pages/faq`, `/pages/contact`, `/pages/privacy-policy`, `/pages/terms`, or add new Markdown pages with footer link toggles and SEO metadata.

## 9. Notifications, API Keys, Outbound Webhooks & Feature Flags (`Notifications`, `API, Webhooks & Flags`)
- **Notifications**: Edit templates for Order Placed, Payment Verified, Dispatched, Refunded, Return Updated, Low-Stock Alert, and Password Reset. View delivery logs, send test previews, and retry failed deliveries.
- **Runtime Feature Flags**: Enable or disable Coupons, Reviews, Wishlists, Returns, Stock Reservations, Gift Cards, Loyalty Points, Partner API v1, Outbound Webhooks, and Courier Adapters live without redeploying.
- **Partner API Keys & Signed Webhooks**: Generate scoped `d4_live_...` Bearer keys for `/api/v1/*` and subscribe external HTTPS endpoints to HMAC-SHA256 signed store lifecycle events with delivery logs and retry controls.

## 10. Store Settings, Theme Presets & Staff RBAC (`Store Settings`, `Staff & Audit`)
- Customize homepage hero copy, announcement bar, **Storefront Theme Preset** (`Gallery White`, `Warm Paper`, `Obsidian Dark`), return window days, reservation TTL, loyalty earn rate, shipping zones, tax/VAT, and payment instructions.
- Manage least-privilege staff accounts (`owner`, `admin`, `store_manager`, `order_manager`, `inventory_staff`) and inspect the full chronological **Audit Log**.
