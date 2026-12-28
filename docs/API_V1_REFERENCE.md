# DRIP 4 — Partner REST API v1 & Outbound Webhooks Reference

All `/api/v1/*` endpoints require a scoped Bearer API key generated under **`/admin` → API, Webhooks & Flags** and require the `public_api_v1_enabled` feature flag to be enabled.

```http
Authorization: Bearer d4_live_<your_key>
Content-Type: application/json
```

## Endpoints

### `GET /api/v1/products`
- **Scope**: `products:read`
- Returns all products with hydrated variants, pricing (integer minor units `paisa`), and stock counts.

### `POST /api/v1/products`
- **Scope**: `products:write`
- Body: `{ name, categoryId, basePriceMinor, description?, status? }`
- Creates a product with default size variants and records an audit log entry.

### `GET /api/v1/orders`
- **Scope**: `orders:read`
- Query params: `?status=processing&limit=50`
- Returns orders with immutable `items` snapshots and financial totals in minor units (`paisa`).

### `GET /api/v1/inventory`
- **Scope**: `inventory:read`
- Returns all variant SKUs, sizes, stock balances, and low-stock thresholds.

### `PATCH /api/v1/inventory`
- **Scope**: `inventory:write`
- Body: `{ sku: "D4-CHOCOLAT-L", delta: 10, note?: "Warehouse restock" }`
- Atomically adjusts variant stock inside a transaction and writes a `stock_movements` ledger entry.

---

## Outbound Signed Webhooks

Subscribed endpoints receive JSON envelopes signed with HMAC-SHA256 using the endpoint's signing secret (`whsec_...`):

- Headers:
  - `X-Drip4-Event`: e.g. `order.created`, `order.updated`, `order.refunded`, `return.requested`, `product.updated`, `inventory.low_stock`
  - `X-Drip4-Delivery-Id`: unique UUID per delivery
  - `X-Drip4-Signature`: `sha256=<hex-hmac-sha256-of-raw-body>`
- Verification (Node.js):
```ts
const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
```
- Failed deliveries are logged in `webhook_deliveries` with exponential backoff metadata and can be retried from `/admin`.
