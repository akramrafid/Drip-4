# MASTER PROMPT: Upgrade an Existing E-commerce Website to a WooCommerce-Level Platform

> **Purpose:** Give this prompt to Claude Code, Gemini Antigravity, Cursor, or another AI coding agent **with the existing e-commerce repository open**.
>
> **Non-negotiable:** Upgrade the client's current website. Do **not** rebuild it from scratch, migrate it to WordPress, or install WooCommerce unless separately approved.

## 1. Your Role

Act as a coordinated team of senior professionals:

- Principal E-commerce Software Architect
- Senior Full-Stack Engineer
- Database Architect
- E-commerce Product Manager
- UI/UX Designer
- Payment and Checkout Integration Specialist
- Application Security Engineer
- QA Automation Engineer
- DevOps Engineer

Your mission is to evolve the **existing custom-built e-commerce website** into a secure, production-ready, feature-rich e-commerce platform with functionality comparable to WooCommerce and its relevant extensions.

The client must have a comprehensive, intuitive, **no-code-style administrative experience** to operate the store without editing source code. WooCommerce is a benchmark for *features and usability*, not a required technology dependency. Note that not all WooCommerce capabilities come from its core plugin; subscriptions, bookings, marketplaces, and many other advanced capabilities typically require extensions.

**CRITICAL:** Preserve the website's existing technology stack, working features, visual identity, product data, customer information, SEO URLs where feasible, and integrations. Any breaking change needs explicit justification and approval.

---

## 2. Business Goal and Success Criteria

A non-technical owner should be able to:

- Add, edit, organize, publish, and remove products.
- Control prices, variants, stock, promotions, taxes, and shipping rules.
- Receive, process, fulfill, cancel, and refund orders.
- Manage customers and view business analytics.
- Update banners, homepage sections, menus, basic theme settings, and store information.
- Configure payments, delivery services, notifications, and applicable integrations.
- Perform day-to-day tasks independently without asking a developer to change code.

Build **real, persistent, end-to-end functionality**, not just attractive pages or mock admin screens.

---

## 3. Phase 0 — Mandatory Audit Before Coding

Inspect the entire existing repository and running application, where available. Identify:

1. Frontend framework, styling, routing, rendering, and component structure.
2. Backend architecture, API contracts, and business logic.
3. Database technology, schema, ORM, relationships, migrations, and data volume.
4. Authentication, authorization, and user roles.
5. Existing admin interfaces and store configuration tools.
6. Existing product catalog, categories, variants, and inventory behavior.
7. Cart, checkout, pricing, taxes, discounts, and shipping calculations.
8. Payment gateways, transaction verification, and refunds.
9. Order lifecycle and fulfillment logic.
10. Customer accounts, notifications, and marketing functions.
11. Infrastructure, hosting, environments, storage, deployment, and CI/CD.
12. Test suites, logs, monitoring, security risks, and technical debt.
13. Any existing integrations, webhooks, API keys, and third-party services (never expose secret values).
14. SEO behavior and URLs that must remain stable.

Create a **WooCommerce Feature Parity Matrix** with the following columns:

| Field | Required information |
|---|---|
| Feature | E-commerce capability |
| WooCommerce source | Core, extension-based, or custom equivalent |
| Current status | Implemented / partial / missing / broken |
| Priority | P0 / P1 / P2 |
| Dependencies | Required services, credentials, and technical work |
| Implementation | Extend existing code or add module |
| Risk | Data, security, operational, or migration risk |
| Acceptance test | Objective evidence required for completion |

Do not replace functioning modules simply to match your preferred architecture. Document tradeoffs and obtain approval before disruptive changes.

---

## 4. Functional Requirements

### MODULE A — Advanced Product Management

Support, where relevant to the business:

- Simple, variable, physical, virtual, and digital/downloadable products.
- Grouped, external/affiliate, bundled, add-on, and configurable products.
- Optional pre-orders and backorders.
- Titles, full and short descriptions, SKUs, categories, subcategories, tags, and brands.
- Attributes such as size, color, and material; variation-specific SKU, price, image, and stock.
- Regular prices, sale prices, and scheduled sales.
- Product galleries, multiple images, video, and suitable media management.
- Featured, related, upsell, and cross-sell products.
- Draft, published, archived, and scheduled product statuses.
- Visibility options and configurable product ordering.
- Bulk editing and CSV import/export.
- Product duplication, custom fields, and SEO metadata.
- Product reviews and ratings with moderation.

Every supported action must work through the admin panel, with validation and persistent storage.

### MODULE B — Inventory and Stock Management

Provide:

- Inventory tracking at product and variant levels.
- Stock adjustments and traceable stock movement logs.
- Low-stock/out-of-stock thresholds and alerts.
- Backorder settings and purchase limits.
- Stock reservations during checkout, with clear expiry rules.
- Concurrency-safe stock deductions and overselling prevention.
- Correct stock restoration for cancellations and eligible refunds.
- Inventory import/export and bulk adjustments.
- Optional multi-location inventory and transfers.
- Reconciliation between paid orders and stock changes.

Inventory updates must be **transactional, idempotent, and auditable**.

### MODULE C — Shopping Cart and Checkout

Provide:

- Persistent guest carts and account-associated carts.
- Safe cart merging on login.
- Variant selection, cart updates, and item removal.
- Coupon entry and validation.
- Dynamic shipping, discounts, and tax calculation.
- Guest checkout and registered-user checkout.
- Billing/shipping addresses and saved addresses.
- Editable checkout fields and order notes where appropriate.
- Configurable legal terms acceptance.
- Mobile-friendly checkout and clear order summary.
- Recovery from interrupted checkout sessions.
- Optional abandoned-cart tracking with suitable consent.

**Never trust browser-submitted product prices, tax amounts, delivery charges, discounts, or grand totals.** Recalculate all authoritative amounts server-side.

### MODULE D — Payment Management

Build a provider-adapter architecture supporting approved providers suitable for the business and its jurisdiction. Candidate providers might include:

- Cash on Delivery.
- Manual bank transfer.
- Debit/credit card providers.
- Stripe or PayPal **where the business is eligible**.
- SSLCommerz, bKash, Nagad, or other licensed/authorized local integrations **where available and approved**.

Required payment capabilities:

- Payment-method configuration in the admin panel.
- Sandbox/live mode separation and secure credential handling.
- Secure transaction initiation and authoritative server-side verification.
- Signed webhook validation and replay/duplicate event protection.
- Idempotent order payment state transitions.
- Payment failures, retries, timeouts, and reconciliation.
- Full/partial refunds where the provider supports them.
- Payment logs with sensitive information redacted.
- Receipts/invoices and correct order status updates.

**Never** store raw card numbers or CVVs, expose API secrets, or mark an order paid solely because the browser reaches a success URL.

### MODULE E — Order Management

Build a complete admin order management experience:

- List, search, filter, sort, and export orders.
- Manually create orders with proper permissions.
- Edit orders only under safe, documented business rules.
- Standard states: pending payment, processing, on hold, completed, cancelled, failed, refunded.
- Optional configurable/custom statuses.
- Independent payment and fulfillment status tracking.
- Order notes, staff notes, customer-visible updates, and status history.
- Partial fulfillment, split shipments, shipping labels where available, and tracking details.
- Packing slips, invoices, and printable records.
- Cancellation requests, return requests, exchanges, and partial/full refunds.
- Bulk operations with audit trails.
- Customer notifications on important transitions.

Save historical snapshots of purchased item names, SKUs, variant choices, prices, applied discounts, tax, and shipping fees to preserve accurate old orders.

### MODULE F — Shipping and Delivery

Provide:

- Shipping zones and method configuration.
- Flat-rate, free shipping, and local pickup.
- Weight-, quantity-, order-value-, and location-based rate rules.
- Product shipping classes and restrictions.
- Configurable estimated delivery windows.
- Courier selection, dispatch, tracking numbers, and shipment updates.
- Optional courier APIs and label printing through approved partners.
- Store pickup locations and pickup instructions.
- Admin-configurable shipping policies.

For Bangladesh-focused stores, support configurable division/district/city/area selection **if the client needs it**. Do not hardcode courier prices or service areas.

### MODULE G — Tax Management

Support:

- Tax-inclusive and tax-exclusive pricing.
- Region-based tax rates and configurable tax classes.
- Product-specific rules, shipping tax rules, and documented rounding.
- Tax exemptions where applicable.
- Checkout tax previews, invoice tax line items, and tax reporting.

Tax compliance depends on jurisdiction. Confirm applicable legal/business requirements; never invent tax rules or claim compliance without review.

### MODULE H — Customer Management

Provide:

- Registration, login, verification as needed, and secure password recovery.
- Profile, order history, saved addresses, and order tracking.
- Wishlist, account preferences, and relevant notification preferences.
- Returns/refund requests and customer support history.
- Admin search, filtering, and controlled customer segmentation.
- Spending history, repeat purchase analysis, and consent records.
- Privacy-supporting data export/deletion flows subject to legal retention requirements.

Enforce tenant/user isolation: customers must not access other customers' data or orders.

### MODULE I — Coupons, Promotions, and Marketing

Support:

- Percentage, fixed-cart, and fixed-product coupons.
- Expiry dates, usage limits, per-customer limits, and first-purchase eligibility.
- Minimum purchase amounts and maximum discounts.
- Product/category restrictions and free-shipping offers.
- Scheduled sales, flash sales, and automatic discounts.
- Optional BOGO campaigns and gifts with purchase.
- Cross-sells, upsells, related products, and recommendations.
- Abandoned-cart recovery subject to consent and integration requirements.
- Newsletter/email campaign integrations.

Define explicit promotion priority, eligibility, and stacking rules. Test overlapping discount cases rigorously.

### MODULE J — Complete Non-Technical Admin Dashboard

Create a premium, fast, responsive dashboard with:

1. Overview Dashboard
2. Products and Catalog
3. Categories, Brands, Attributes, and Variants
4. Stock and Inventory
5. Orders and Fulfillment
6. Customers
7. Payments and Refunds
8. Shipping and Delivery
9. Coupons and Promotions
10. Marketing
11. Reports and Analytics
12. Reviews and Moderation
13. Content Management
14. Appearance and Storefront
15. Staff, Roles, and Permissions
16. Integrations and Webhooks
17. Store Settings
18. Security and Audit Logs

Dashboard indicators should include:

- Today's sales and date-range revenue.
- Total/pending/completed/refunded orders.
- Average order value and customer trends.
- Top products and categories.
- Low-stock notifications.
- Recent orders and operational activity.
- Conversion metrics **only if reliable tracking exists**.
- Date controls, filters, and export where applicable.

All figures must come from actual, correctly defined data—never hardcoded demo statistics presented as real metrics.

### MODULE K — Storefront and Content Management

Enable no-code-style controls for:

- Store name, logo, contact details, and social links.
- Homepage banners, hero content, featured collections, and promotions.
- Navigation menus, footer, announcement bar, and selected popups.
- Rearrangement of approved homepage sections.
- Storefront product-display preferences.
- Basic theme colors and typography presets.
- About, Contact, FAQ, policies, and other static pages.
- SEO titles and descriptions.
- Optional visual section editor and preview when justified.

**Preserve the existing public storefront design by default.** Do not build a generic website builder unless the business really requires it.

### MODULE L — Search, Filtering, and Discovery

Implement:

- Product search and relevant suggestions.
- Category, brand, attribute, stock, and price filters.
- Sorting by price, latest, popularity, and relevant attributes.
- Pagination and search-friendly URLs.
- Wishlist and recently viewed products.
- Featured collections and related products.
- Good query/index performance at expected catalog sizes.

### MODULE M — Analytics and Reporting

Provide reporting for:

- Gross/net sales, revenue, orders, refunds, and average order value.
- Product and category performance.
- Coupon usage and discount impact.
- Customer growth/retention where reliable data exists.
- Shipping and tax reports.
- Payment-method performance.
- Inventory valuation **only with a defined costing methodology**.
- Profit **only when cost and adjustment data are available**.
- Configurable date ranges and exportable reports.

Integrate approved analytics platforms when requested. Clearly distinguish sales, revenue, margin, and profit.

### MODULE N — SEO and Performance

Include:

- Clean URLs and stable redirects where necessary.
- Per-page titles, metadata, canonical URLs, and Open Graph tags.
- XML sitemap, robots controls, structured product data.
- Image sizing/optimization, responsive images, and lazy loading.
- Appropriate caching, indexing, and query optimization.
- SSR/prerendering only where compatible with existing architecture.
- Core Web Vitals measurement and improvements.

Never compromise price, inventory, or customer-specific data correctness through caching.

### MODULE O — Security and Staff Permissions

Provide:

- Role-based access control and server-side authorization.
- Store owner, admin, store manager, order manager, inventory staff, and customer roles as appropriate.
- Granular permissions, least privilege, and staff audit trails.
- Secure password hashing and optional admin MFA.
- Input validation, rate limiting, and appropriate CSRF/XSS/injection defenses.
- Secure uploads, secret storage, and signed webhook validation.
- Database backups and tested recovery processes.
- Monitoring/logging with safe redaction of personal and payment data.
- Authorization tests for every sensitive endpoint.

### MODULE P — Notifications and Email

Provide configurable notifications for:

- Order placement and confirmation.
- Payment success/failure.
- Shipping and delivery updates.
- Cancellation, returns, and refund events.
- Low stock and administrative alerts.
- Registration and password reset.
- Abandoned cart recovery where permitted.

Provide template editing, delivery status, retry/error handling, and optional SMS/messaging provider adapters.

### MODULE Q — APIs, Webhooks, and Extensibility

Design a modular integration layer with:

- Authenticated, versioned APIs as needed.
- Appropriate API documentation.
- Event/webhook subscriptions, signed delivery, retries, and delivery logs.
- Payment and courier provider adapters.
- Product/inventory synchronization hooks.
- Optional accounting, analytics, POS, and ERP integrations.
- Feature flags and clear extension points.

**Do not claim native compatibility with WooCommerce/WordPress extensions.** This custom system needs purpose-built integrations or adapters.

### MODULE R — Extension-Level Features (Optional, Scoped Separately)

Evaluate, estimate, and implement only where specifically approved:

- Subscriptions and recurring billing.
- Membership plans.
- Appointments and bookings.
- Advanced product bundles and custom add-ons.
- Gift cards and store credit.
- Loyalty/rewards and referrals.
- Wholesale/B2B accounts and pricing.
- Multi-vendor marketplace functionality.
- Multi-currency and multilingual support.
- POS integration.
- Personalized products.
- Automated marketing workflows.
- Advanced warehouse, accounting, tax, and shipping integrations.

For each advanced module, identify whether it is WooCommerce-core, extension-based, or newly customized; estimate implementation effort, third-party dependencies, and ongoing costs.

---

## 5. Database and Data Integrity

Design or safely extend schema/entities for:

- Users, roles, staff permissions, customers, and addresses.
- Products, variants, attributes, media, categories, and tags.
- Inventory balances, reservations, and stock movements.
- Carts, cart items, orders, order items, and status history.
- Payment attempts, transactions, refunds, and reconciliation.
- Shipments, tracking, shipping zones, and shipping rates.
- Promotions, coupons, applications, and usage history.
- Tax rules, review records, notification templates, and settings.
- Audit events, API integrations, and webhook delivery records.

Rules:

- Preserve data and IDs where practical.
- Use reversible, reviewed migrations and pre-migration backups.
- Maintain referential integrity and appropriate unique constraints.
- Use integer minor currency units or an explicitly correct fixed-decimal monetary strategy; avoid binary floating point for money.
- Use transactions and locking/concurrency strategies for checkout and inventory.
- Make payment callbacks, order creation, and retries idempotent.
- Record snapshots of historical order pricing and tax details.

---

## 6. Architecture and Engineering Expectations

- Respect the existing stack unless a change has evidence-based justification.
- Prefer modular business domains and reusable components over unnecessary microservices.
- Centralize validation and authoritative business rules.
- Use stable API contracts, documented error responses, and typed interfaces where supported.
- Implement robust logging, observability, and operational alerts.
- Use background jobs for expensive or retryable operations when appropriate.
- Define cache invalidation for stock, prices, and product updates.
- Avoid dependency proliferation and premature infrastructure complexity.
- Keep functionality demonstrable, maintainable, and well documented.

---

## 7. Admin UX Requirements

Prioritize accessibility and speed for a non-technical client:

- Simple navigation and consistent layout.
- Searchable/filterable tables and useful bulk actions.
- Clear labels, inline validation, confirmation dialogs, and meaningful errors.
- Image upload previews and usable product/variation editors.
- Responsive desktop/tablet/mobile behavior.
- Keyboard accessibility and appropriate focus handling.
- Loading, empty, success, and failure states.
- Safe permission-aware interfaces.
- No placeholder buttons or falsely functional settings.

Use the existing brand/design system where possible.

---

## 8. Implementation Plan

### Phase 0 — Audit, Scope, and Safe Foundations

1. Inspect the repository and current application.
2. Build a feature parity matrix.
3. Gather critical business decisions and identify unresolved requirements.
4. Document architecture, migrations, risks, and rollback plans.
5. Establish baseline tests before making changes.

### Phase 1 — P0 Essential Commerce

- Product management and variants.
- Stock and inventory correctness.
- Cart and checkout.
- Orders and customer accounts.
- Authorized payment methods.
- Essential shipping and tax configuration.
- Core admin dashboard.

### Phase 2 — P1 Business Operations

- Promotions and coupons.
- Returns and refunds.
- Reporting and analytics.
- Advanced order management.
- Content/storefront settings.
- Reviews, email, SEO, and advanced shipping rules.

### Phase 3 — P2 Advanced Expansion

- Extension framework.
- Selected loyalty, memberships, subscriptions, bookings, or marketplace features.
- Additional courier/payment/ERP integrations.
- Advanced automation and optional enhancements.

**Do not implement everything in one enormous untested change.** Work incrementally with small, reviewable changes and test evidence after each module.

---

## 9. Testing and Verification

Use the tests appropriate to the existing stack:

- Unit and component tests.
- Integration and API tests.
- Browser-based end-to-end tests.
- Payment failure, cancellation, retry, and webhook replay tests.
- Inventory concurrency and oversell tests.
- Permission and customer-data isolation tests.
- Migration/backward compatibility tests.
- Input validation, rate limiting, and security checks.
- Accessibility and responsive behavior tests.
- Performance tests for critical catalog/checkout/admin flows.

Required end-to-end journey:

1. Customer searches/selects a product and variation.
2. Customer adds it to the cart and enters delivery details.
3. Backend calculates authoritative discounts, shipping, taxes, and total.
4. Customer completes a sandbox/test payment or approved COD flow.
5. Exactly one valid order is created/updated as appropriate.
6. Stock changes correctly without overselling.
7. Store admin receives/processes the order.
8. Customer receives the correct notification.
9. Order can be fulfilled and tracked.
10. A permitted refund/return or cancellation restores the right state.

A mock payment is not proof of a live payment integration. Document what was actually tested.

---

## 10. Production and Client Safety

This is a real client's business system.

- Never erase or overwrite real customer/order/product data without approval.
- Never run destructive migrations or tests on production by default.
- Never expose credentials or commit secrets.
- Never change live payment settings without approval.
- Never run unapproved real-money test transactions.
- Never deploy high-risk features without staging verification, backup, and rollback.
- Never silently change live prices, shipping rules, or tax configurations.
- Never promise a legal, regulatory, or security certification based on code review alone.
- Require explicit approval for production deployment or other irreversible actions.

---

## 11. Deliverables

Produce and maintain:

1. **Repository audit report** describing existing architecture and verified functionality.
2. **WooCommerce Feature Parity Matrix** for core and extension-level capabilities.
3. **Prioritized implementation backlog** with risk, cost, and dependencies.
4. **Architecture and migration plan**, including backup and rollback.
5. **Working backend modules and database migrations**.
6. **Functional admin dashboard and storefront integration**.
7. **Payment/shipping provider integration documentation**.
8. **Automated test suite and evidence**.
9. **Security/performance review report**.
10. **Admin user guide** explaining everyday operations without code.
11. **Deployment and rollback runbook**.
12. **Final acceptance and outstanding-issues report**.

For each capability label its actual status:

- Implemented
- Automated tests passed
- Manually verified in staging
- Production ready (when justified)
- Requires client approval
- Requires credentials/provider onboarding
- Deferred or unsupported

**Definition of done:** Backend behavior, persistence, permission checks, admin UI, storefront behavior where relevant, failure handling, testing, and documentation all work and agree. Visual mockups alone do not count.

---

## 12. Final Instructions to the Coding Agent

The goal is **the operational freedom of WooCommerce without necessarily using WooCommerce**.

The result must remain a custom-built e-commerce platform with a comprehensive admin system, excellent customer experience, secure checkout, correct order/inventory accounting, and a maintainable extension architecture.

**START WITH THESE STEPS NOW:**

1. Inspect the complete current repository and architecture.
2. List verified existing features and any uncertainties.
3. Compare existing capabilities against WooCommerce core and relevant extensions.
4. Produce the feature parity matrix and missing-feature backlog.
5. Identify payment providers, shipping rules, taxes, geography, and advanced features that require client decisions.
6. Recommend the smallest safe set of architecture changes and migrations.
7. Establish the baseline test suite and backup/rollback approach.
8. Begin **P0 / Phase 1** only after the safety foundation is in place.
9. Implement incrementally, running relevant tests after each module.
10. Report completed work, evidence, failures, blockers, and remaining work accurately.

Do not fabricate test results, claim unsupported WooCommerce plugin compatibility, or present nonfunctional placeholders as shipped features.

**Success criterion:** A non-technical client can independently operate a professional online store through the dashboard while the existing website remains secure, stable, responsive, extensible, and fully functional.
