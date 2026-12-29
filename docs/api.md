# bermooda REST API

This document describes the public REST API introduced in W2. The API is built now and will be promoted for general availability after W8 (rate limiting, RBAC, and Postgres hardening).

## Base URLs

| Audience   | Base URL        |
| ---------- | --------------- |
| Storefront | `/api/v1`       |
| Admin      | `/api/admin/v1` |

## Authentication

### Storefront API

Storefront catalog, search, cart, and checkout endpoints are **public** — no API key is required. Cart access is controlled by the cart token (a UUID returned when the cart is created).

### Admin API

Most `/api/admin/v1/*` endpoints require an Admin API key in the `Authorization` header:

```
Authorization: Bearer berm_<your_key>
```

**Bootstrap (no existing key):**

1. Prefer **CLI seed / `npm run cli:bootstrap`** — creates the first admin (if needed), marks setup complete, prints a one-time bootstrap `berm_` key, writes `.bermooda/bootstrap-api-key`, and may append `BERMOODA_API_KEY` to `.env`. Then run `bermooda mcp init` from [@bermooda/cli](https://github.com/bermooda/cli).
2. Or use the unauthenticated setup endpoints below with `SETUP_TOKEN` (see `.env.example`).

**Creating additional keys:** `POST /api/admin/v1/api-keys` (requires an existing admin key), or **Admin → API**.

**Scopes:**

| Scope                                  | Access                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `admin`                                | Full Admin API (recommended for agents / MCP). Implies all granular scopes below except `storefront`. |
| `storefront`                           | Reserved for future storefront-scoped credentials                                                     |
| `settings:read` / `settings:write`     | Shop settings                                                                                         |
| `products:read` / `products:write`     | Catalog products                                                                                      |
| `categories:read` / `categories:write` | Categories                                                                                            |
| `orders:read` / `orders:write`         | Orders                                                                                                |
| `media:read` / `media:write`           | Media metadata + upload                                                                               |
| `inventory:read` / `inventory:write`   | Locations + inventory levels                                                                          |
| `webhooks:read` / `webhooks:write`     | Webhook subscriptions                                                                                 |
| `themes:write` / `plugins:write`       | Theme activate / plugin enable                                                                        |
| `audit:read`                           | Audit log read                                                                                        |
| `imports:write`                        | CSV imports                                                                                           |

Keys may call `/api/admin/v1` when they have `admin` or any granular admin-area scope. Individual routes may require a specific scope; `admin` always satisfies those checks.

### Setup endpoints (no API key)

These live under `/api/admin/v1/setup*` and are **not** API-key authenticated. They share a strict `setup` rate limit (10 requests/min per client and path, 50 over all of them).

`SETUP_TOKEN` is sent as `X-Setup-Token: <token>` or `Authorization: Bearer <token>`. It stays valid until you remove it from the environment; the endpoints themselves only act once (first admin, first key). Set it on any publicly reachable deployment before first start, and create the first admin right away: the token guards these endpoints, not the form that `/admin` shows while there is no admin. A missing or wrong token returns `401` with `code: "SETUP_TOKEN_REQUIRED"`. Unexpected server errors return `500` with `code: "INTERNAL_ERROR"` and no internal details.

#### `GET /api/admin/v1/setup`

Bootstrap readiness snapshot: `onboardingAvailable`, `adminExists`, `adminSetupComplete`, `apiKeyCount`, `bootstrapApiKeyAvailable`, `setupTokenConfigured`.

#### `POST /api/admin/v1/setup/admin`

Create the first admin when onboarding is still available (same gate as the Admin UI). When `SETUP_TOKEN` is configured, the request must include it; when it is unset, the endpoint is open only while onboarding is available and answers `401` after that.

**Body:** `{ "name": "...", "email": "...", "password": "...", "confirmPassword": "..." }` — `confirmPassword` defaults to `password` when omitted.

Errors: `401 SETUP_TOKEN_REQUIRED` (missing or wrong token when `SETUP_TOKEN` is configured, or onboarding closed while it is not), `409` to a valid token when setup is already complete, `422` with `fieldErrors` + `fields` on validation failure.

#### `POST /api/admin/v1/setup/api-key`

Create the **first** API key when none exist. Requires `SETUP_TOKEN` via `X-Setup-Token` or `Authorization: Bearer <SETUP_TOKEN>`. Returns `{ "key": "berm_...", "apiKey": { ... } }` once.

**Body (optional):** `{ "label": "bootstrap", "scopes": ["admin"], "expiresAt": null }`.

Errors: `401 SETUP_TOKEN_REQUIRED`, `409 BOOTSTRAP_KEY_EXISTS`, `422 ADMIN_REQUIRED` (create the first admin first), `400` for invalid input.

When `SETUP_TOKEN` is unset, this endpoint always returns `401`; use CLI seed/bootstrap instead.

## Error responses

Errors return JSON with a machine-readable `code` field (except `405`, see below):

```json
{ "error": "Invalid API key", "code": "KEY_INVALID" }
```

| HTTP status | Meaning                                                 |
| ----------- | ------------------------------------------------------- |
| 400         | Bad request (missing or invalid body)                   |
| 401         | Missing or invalid API key                              |
| 403         | API key lacks the required scope                        |
| 404         | Resource not found                                      |
| 405         | Method not allowed (plain text, with an `Allow` header) |
| 422         | Business logic error (see `code`)                       |

---

## Storefront API (`/api/v1`)

### Catalog

#### `GET /api/v1/catalog`

List published products.

**Query params:** `page`, `limit` (1–100; invalid values fall back to page 1 and limit 20), `locale`, `currency`, `categoryId`

**Response:**

```json
{
  "products": [...],
  "total": 42,
  "page": 1,
  "limit": 20
}
```

#### `GET /api/v1/catalog/:id`

Get a single product by id.

**Query params:** `locale`, `currency`

---

### Categories

#### `GET /api/v1/categories`

List all categories.

**Query params:** `locale`

---

### Search

#### `GET /api/v1/search`

Search products.

**Query params:** `q`, `page`, `limit` (as for the catalog), `locale`, `currency`, `categoryId`, `priceMin`, `priceMax` (cents), `inStock` (`1`), `sortBy` (`relevance`, `newest`, `price`), `sortDir` (`asc`, `desc`; for `price`)

`sortBy=price` orders every match, not each page, by the price in the response: the first variant's in `currency`. Products without a price in it come last. `priceMin` and `priceMax` match products with any variant in the range.

---

### Product reviews

#### `GET /api/v1/products/:productId/reviews`

List approved reviews for a product.

**Query params:** `page` (default 1), `limit` (default 10, max 100)

**Response:**

```json
{
  "reviews": [...],
  "total": 12,
  "page": 1,
  "limit": 10,
  "totalPages": 2
}
```

#### `POST /api/v1/products/:productId/reviews`

Submit a product review (status starts as `pending` until moderated).

**Body:** `{ "customerId": "...", "rating": 5, "title": "Optional", "body": "Great product" }`

`customerId` needs proof that the request may act for that customer: the customer's own session cookie, or `Authorization: Bearer berm_<key>` with the `orders:write` (or `admin`) scope. Otherwise the answer is `403` with `code: "CUSTOMER_NOT_AUTHORIZED"`. Never send an API key from a browser.

**Response:** `201` with `{ "review": { ... } }`, the fields of the list above

---

### Cart

#### `POST /api/v1/cart`

Create a new cart.

**Body:**

```json
{ "currency": "USD", "customerId": "optional" }
```

`customerId` needs proof that the request may act for that customer: the customer's own session cookie, or `Authorization: Bearer berm_<key>` with the `orders:write` (or `admin`) scope. Otherwise the answer is `403` with `code: "CUSTOMER_NOT_AUTHORIZED"`. Never send an API key from a browser. Leave `customerId` out for guests.

**Response:** `201` with `{ "cart": { ... } }`

#### `GET /api/v1/cart/:token`

Get a cart by its token.

#### `DELETE /api/v1/cart/:token`

Delete a cart.

#### `POST /api/v1/cart/:token/lines`

Add a line to the cart.

**Body:**

```json
{ "variantId": "cld...", "quantity": 2, "currency": "USD" }
```

#### `PATCH /api/v1/cart/:token/lines/:lineId`

Update a line's quantity.

**Body:** `{ "quantity": 3 }` — set to `0` or negative to remove.

#### `DELETE /api/v1/cart/:token/lines/:lineId`

Remove a line from the cart.

Both answer `404` with `code: "LINE_NOT_FOUND"` when the line is not in the cart.

---

### Checkout

#### `POST /api/v1/checkout`

Create a checkout session from a cart.

**Body:**

```json
{
  "cartToken": "uuid...",
  "email": "guest@example.com",
  "customerId": "optional"
}
```

`customerId` needs the same proof as in `POST /api/v1/cart`.

**Response:** `201` with `{ "session": { ... } }`

#### `GET /api/v1/checkout/:id`

Get a checkout session.

#### `POST /api/v1/checkout/:id/update`

Update checkout session fields. Pass a full payload with `shippingAddressJson`, `shippingOptionJson`, and `paymentProvider` to validate a complete checkout before order placement.

| Field                                       | Notes                                                                                                                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`, `vatId`, `couponCode`              |                                                                                                                                                                                                                  |
| `paymentProvider`, `giftCardCode`           |                                                                                                                                                                                                                  |
| `shippingAddressJson`, `billingAddressJson` | A JSON string or an object                                                                                                                                                                                       |
| `shippingOptionJson`                        | A JSON string or an object. Only its `id` is read: the shop stores its own current quote. Needs a shipping address, sent now or before. A new address drops a stored option that the shop does not offer for it. |
| `storeCreditCents`, `loyaltyPointsCents`    | Non-negative integers. More than `0` needs the same proof as `customerId` in `POST /api/v1/cart`, for the session's customer.                                                                                    |

Other fields are ignored, `taxExempt` included: only the shop's own code can exempt a session from tax.

Errors: `403` `CUSTOMER_NOT_AUTHORIZED`; `422` `SHIPPING_OPTION_UNAVAILABLE`, `MISSING_SHIPPING_ADDRESS` or `INVALID_FIELD`.

A checkout that has placed its order takes no more changes: `409` with `code: "CHECKOUT_SESSION_COMPLETED"`. Create a new session for the next order.

---

## Admin API (`/api/admin/v1`)

Authenticated endpoints require `Authorization: Bearer berm_<key>` with `admin` scope. Setup routes are listed under Authentication above.

### Settings

#### `GET /api/admin/v1/settings`

Shop settings snapshot: general, currencies, locales, tax, shipping zones, SEO, address validation.

#### `PATCH /api/admin/v1/settings`

Update **one section per request**.

**Body examples:**

```json
{ "general": { "shopName": "Acme", "contactEmail": "hello@acme.test" } }
{ "currencies": { "defaultCurrency": "USD", "currencies": ["USD", "EUR"] } }
{ "locales": { "defaultLocale": "en", "locales": ["en", "de"] } }
{ "tax": { "mode": "exclusive", "regions": [] } }
{ "shipping": { "zones": [] } }
{ "seo": { "metaTitle": "Acme Shop" } }
{ "addressValidation": { "provider": "noop" } }
```

Theme activation and plugin enablement use dedicated `/themes` and `/plugins` routes (not settings PATCH).

### Themes

#### `GET /api/admin/v1/themes`

List registered themes, active theme id/manifest, and active theme settings values.

#### `PATCH /api/admin/v1/themes`

Activate a theme and/or save settings for the active theme.

```json
{ "themeId": "@bermooda/theme-default" }
{ "settings": { "someKey": "value" } }
```

### Plugins

#### `GET /api/admin/v1/plugins`

List registered plugins, enabled ids, display order, and per-plugin settings.

#### `PATCH /api/admin/v1/plugins`

Enable/disable, reorder, and/or save settings.

```json
{ "pluginId": "@bermooda/plugin-meilisearch", "enabled": true }
{ "order": ["@bermooda/plugin-meilisearch"] }
{ "pluginId": "@bermooda/plugin-meilisearch", "settings": { "apiKey": "..." } }
```

### Categories

#### `GET /api/admin/v1/categories`

List category tree. Query: `locale`.

#### `POST /api/admin/v1/categories`

Create a category.

**Body:** `{ "title": "Shirts", "slug": "shirts", "locale": "en", "parentId": null, "position": 0 }` — `name` is accepted as an alias for `title`.

#### `GET /api/admin/v1/categories/:id`

Get a category (with children/products). Query: `locale`.

#### `PATCH /api/admin/v1/categories/:id`

Update title/slug/parent/position.

#### `DELETE /api/admin/v1/categories/:id`

Recursively delete a category and its descendants.

### Products

#### `GET /api/admin/v1/products`

List products (all — including unpublished).

**Query params:** `page`, `limit`, `locale`, `currency`, `categoryId`, `published`

#### `POST /api/admin/v1/products`

Create a product. `title` and `locale` are required (400 `PRODUCT_INVALID` otherwise); see `createProduct` in `app/core/catalog/index.server.js` for the other fields.

#### `GET /api/admin/v1/products/:id`

Get a product by id.

#### `PATCH /api/admin/v1/products/:id`

Update a product.

#### `DELETE /api/admin/v1/products/:id`

Delete a product.

### Collections

#### `GET /api/admin/v1/collections` / `POST /api/admin/v1/collections`

List or create collections. Query: `page`, `limit`, `q`, `published`.

#### `GET|PATCH|DELETE /api/admin/v1/collections/:id`

Get, update, or delete a collection.

### Imports

#### `POST /api/admin/v1/imports`

Import products from CSV (multipart or JSON payload — see route module).

`inventory_count` is the stock across all locations, as in the products export: the default location takes what the others do not hold. Leave it empty to keep the stock. A row with less than the other locations hold is reported in `errors` and not imported.

### Inventory

#### `GET /api/admin/v1/inventory/locations`

List locations with inventory levels.

#### `POST /api/admin/v1/inventory/locations`

Create a location. Body: `{ "name": "Warehouse", "code": "WH1", "allowsPickup": false }`.

#### `PUT /api/admin/v1/inventory/levels`

Set stock for a variant at a location. Requires `inventory:write` (or `admin`).

**Body:** `{ "variantId": "…", "locationId": "…", "quantity": 10 }`

### Orders

#### `GET /api/admin/v1/orders`

List orders.

**Query params:** `page`, `limit`, `status`, `customerId`

#### `GET /api/admin/v1/orders/:id`

Get a single order with lines, shipments, and refunds.

#### `PATCH /api/admin/v1/orders/:id`

Update order status.

**Body:** `{ "status": "confirmed" }`

Valid statuses: `pending`, `pending_payment`, `confirmed`, `paid`, `fulfilled`, `cancelled`, `refunded`.

`cancelled` cancels the order: unshipped items go back in stock, and the gift card, store credit and loyalty points it was paid with are returned. Cancelling again changes nothing. **The payment is not refunded**: create a refund for it, before or after. A cancelled or refunded order can't be reopened (`422`, `INVALID_ORDER_STATUS_TRANSITION`).

#### `POST /api/admin/v1/orders/:id/refunds`

Refund part or all of the order's payment through its payment provider. Orders paid by hand (`manual`), or without a payment reference, only get the refund recorded.

**Body:** `{ "amountCents": 1000, "reason": "Customer request", "providerRefundId": "optional" }` — with `providerRefundId`, the refund was already made at the provider and is only recorded.

`amountCents` is a positive integer, at most what was charged less earlier refunds. Refunding all of it makes the order `refunded` and puts unshipped items back in stock; a partial refund restocks nothing. An order also paid with a gift card, store credit or loyalty points keeps its status: cancel it to return those.

A refund's `status` is `succeeded`, `pending` (accepted by the provider, not settled), `failed`, `processing` (being made) or `unconfirmed` (the provider's answer was lost).

| Status | `code`                     | Meaning                                                                                                                                                            |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400`  | `INVALID_REFUND_AMOUNT`    | Not a positive whole number of cents, or not payable in the currency                                                                                               |
| `404`  | `ORDER_NOT_FOUND`          |                                                                                                                                                                    |
| `409`  | `REFUND_IN_PROGRESS`       | The same refund (amount and reason) is being made by another request                                                                                               |
| `422`  | `ORDER_NOT_PAID`           |                                                                                                                                                                    |
| `422`  | `REFUND_EXCEEDS_REMAINING` | More than what is left of the payment                                                                                                                              |
| `502`  | `REFUND_FAILED`            | The provider refused; no money moved                                                                                                                               |
| `502`  | `REFUND_UNCONFIRMED`       | The provider may have made the refund. Check there first; if it is missing, send the same amount and reason again, which continues this refund instead of a second |

#### `POST /api/admin/v1/orders/:id/shipments`

Create a shipment.

**Body:** `{ "carrier": "FedEx", "trackingNumber": "...", "trackingUrl": "..." }`

#### `POST /api/admin/v1/orders/:id/returns`

Create a return request for an order.

**Body:** `{ "reason": "Damaged item", "lines": [{ "orderLineId": "...", "quantity": 1 }] }`

#### `GET /api/admin/v1/returns`

List returns with pagination. Also returns `returnStatuses` and `returnResolutions`.

**Query params:** `page`, `limit`, `status`, `orderId`, `customerId`

#### `GET /api/admin/v1/returns/:id`

Get a single return with lines and order summary.

#### `POST /api/admin/v1/returns/:id/approve`

Approve a requested return.

**Body:** `{ "resolution": "refund" }` — optional; defaults to `refund`.

#### `POST /api/admin/v1/returns/:id/receive`

Mark an approved return as received and restock inventory.

#### `POST /api/admin/v1/returns/:id/complete`

Complete a received return with refund, store credit, or exchange.

**Body:** `{ "resolution": "refund", "refundAmountCents": 1000 }` — `refundAmountCents` is optional; defaults to line totals and, for a refund, to at most what is left of the payment.

A refund fails with the codes of [`POST /orders/:id/refunds`](#post-apiadminv1ordersidrefunds); the return then stays `received` and can be completed again.

#### `POST /api/admin/v1/returns/:id/cancel`

Cancel a return before it is received.

---

### Reviews

#### `GET /api/admin/v1/reviews`

List reviews with pagination. Also returns `reviewStatuses`.

**Query params:** `page`, `limit`, `status` (`pending`, `approved`, `rejected`, or `all`), `productId`, `customerId`

#### `GET /api/admin/v1/reviews/:id`

Get a single review with product title and customer summary.

#### `PATCH /api/admin/v1/reviews/:id`

Moderate a review.

**Body:** `{ "status": "approved" }` — one of `pending`, `approved`, or `rejected`.

#### `DELETE /api/admin/v1/reviews/:id`

Delete a review permanently.

---

### Customers

#### `GET /api/admin/v1/customers`

List customers.

**Query params:** `page`, `limit`

#### `GET /api/admin/v1/customers/:id`

Get a customer with addresses.

#### `PATCH /api/admin/v1/customers/:id`

Update customer details.

**Body:** `{ "name": "Jane Doe", "phone": "+1555...", "preferredLocale": "en" }`

#### `GET /api/admin/v1/customers/:id/consent`

Get parsed consent flags and erasure state for a customer.

#### `PATCH /api/admin/v1/customers/:id/consent`

Update stored consent preferences.

**Body:** `{ "analytics": true, "marketing": false }` — include only fields to change.

#### `GET /api/admin/v1/customers/:id/data-export`

Export the personal data the shop stores about a customer as a portable JSON bundle ([what is in it](customer-data.md#export)). Guest orders, checkouts and stock alerts with the same email are included only when the customer has verified it: `includesGuestRecords` tells. Cart and session tokens and full gift card codes are left out.

#### `POST /api/admin/v1/customers/:id/erase`

Delete or anonymize a customer's personal data, guest orders with the same email included, while preserving order history ([what happens to which data](customer-data.md#what-erasing-does)). Cannot be undone. Returns `{ customerId, anonymizedEmail }`. Responds with `409` when the customer was already erased.

---

### Admin users

#### `GET /api/admin/v1/admin-users`

List admin and staff users.

#### `GET /api/admin/v1/admin-users/:id`

Get an admin/staff user.

#### `PATCH /api/admin/v1/admin-users/:id`

Update an admin/staff user's role.

**Body:** `{ "role": "admin" }` or `{ "role": "staff" }`

Responds with `409 LAST_ADMIN` when it would leave the shop without an admin. What each role may do in the admin is in [docs/auth.md](auth.md#staff-permissions).

---

### Audit log

Successful Admin API mutations (non-GET) are recorded with `actorType: api_key` (API key id / label). Admin UI mutations use `actorType: admin`. Domain events use `actorType: system`.

#### `GET /api/admin/v1/audit-logs`

List audit log entries with pagination. Also returns `supportedEvents` (domain events recorded by the system subscriber).

**Query params:** `page` (default 1), `limit` (default 50, max 100), `action`, `entityType`, `actorId`

#### `GET /api/admin/v1/audit-logs/:id`

Get a single audit log entry.

---

### Media

#### `POST /api/admin/v1/media`

Upload an image (`multipart/form-data`, field `file`): JPEG, PNG, WebP, GIF or AVIF, up to 20 MiB and 64 megapixels. Requires `media:write` (or `admin`). Returns `{ media }` (201).

The file's content decides its type, not its name or `Content-Type`, so `media.mimeType` can differ from what you sent. Private metadata (EXIF, GPS position) is removed ([storage](storage.md#accepted-files)).

Errors: `400` `INVALID_BODY`, `INVALID_FILE` (no `file` field), `FILE_REQUIRED` (empty file) or `STORAGE_NOT_CONFIGURED`; `415` `UNSUPPORTED_FILE_TYPE`; `422` `INVALID_IMAGE` (damaged) or `IMAGE_TOO_LARGE` (too many pixels); `502` `STORAGE_FAILED` (nothing was saved; try again).

#### `GET /api/admin/v1/media/:id`

Get media metadata. Requires `media:read` (or `admin`).

---

### Discounts

#### `GET /api/admin/v1/discounts`

List discounts.

**Query params:** `page`, `limit`, `active`

#### `POST /api/admin/v1/discounts`

Create a discount.

#### `GET /api/admin/v1/discounts/:id`

Get a discount by id.

#### `PATCH /api/admin/v1/discounts/:id`

Update a discount.

#### `DELETE /api/admin/v1/discounts/:id`

Delete a discount.

---

### API Keys

#### `GET /api/admin/v1/api-keys`

List all API keys (key hashes are never returned). Query: `page`, `limit`.

#### `POST /api/admin/v1/api-keys`

Create an API key. The raw `key` is returned **once**.

**Body:** `{ "label": "CI", "scopes": ["admin"], "expiresAt": null }`

#### `GET /api/admin/v1/api-keys/:id`

Get an API key metadata record.

#### `DELETE /api/admin/v1/api-keys/:id`

Revoke (permanently delete) an API key.

For the **first** key with no existing credentials, use CLI seed/bootstrap or `POST /api/admin/v1/setup/api-key`.

---

### Webhook Subscriptions

#### `GET /api/admin/v1/webhook-subscriptions`

List webhook subscriptions with pagination. Also returns `supportedEvents`.

Query params: `page` (default 1), `limit` (default 50, max 100).

#### `POST /api/admin/v1/webhook-subscriptions`

Create a webhook subscription.

**Body:**

```json
{
  "url": "https://example.com/webhook",
  "events": ["order.created", "payment.refunded"],
  "secret": "whsec_your_secret_here",
  "label": "My ERP"
}
```

Use `"*"` in the `events` array to receive all domain events.

`url` must be an `http` or `https` URL of a public host ([Where deliveries may go](#where-deliveries-may-go)); otherwise the request fails with `URL_INVALID` or `URL_NOT_ALLOWED`. No response contains the `secret`: keep your copy, or set a new one with `PATCH`.

#### `GET /api/admin/v1/webhook-subscriptions/:id`

Get a subscription plus its recent delivery history. A `pending` delivery is attempted again at `nextRetryAt`. Deliveries are kept for 30 days.

#### `PATCH /api/admin/v1/webhook-subscriptions/:id`

Update a subscription. Supported fields: `active`, `label`, `url`, `events`, `secret`.

#### `DELETE /api/admin/v1/webhook-subscriptions/:id`

Delete a webhook subscription and all its delivery records.

---

### Marketing

#### `GET /api/admin/v1/marketing/segments`

List marketing segments with pagination.

Query params: `page` (default 1), `limit` (default 50, max 100).

#### `POST /api/admin/v1/marketing/segments`

Create a marketing segment.

```json
{
  "name": "VIP customers",
  "rules": {
    "minOrders": 3,
    "minSpentCents": 10000,
    "customerGroupId": "..."
  }
}
```

#### `GET /api/admin/v1/marketing/segments/:id`

Get a segment by id (includes parsed `rules`).

#### `PATCH /api/admin/v1/marketing/segments/:id`

Update a segment name and/or rules.

#### `DELETE /api/admin/v1/marketing/segments/:id`

Delete a segment and its campaigns.

#### `GET /api/admin/v1/marketing/campaigns`

List email campaigns with pagination.

#### `POST /api/admin/v1/marketing/campaigns`

Create a campaign for a segment.

```json
{
  "segmentId": "...",
  "name": "Summer sale",
  "subject": "Don't miss out",
  "bodyHtml": "<p>Hi {{name}}, ...</p>"
}
```

#### `GET /api/admin/v1/marketing/campaigns/:id`

Get a campaign by id.

#### `POST /api/admin/v1/marketing/campaigns/:id/send`

Send a draft or scheduled campaign to matching segment customers with marketing consent.

#### `GET /api/admin/v1/marketing/abandoned-cart-sequences`

List abandoned-cart sequence steps with pagination.

#### `POST /api/admin/v1/marketing/abandoned-cart-sequences`

Create a sequence step.

```json
{
  "name": "First reminder",
  "stepNumber": 1,
  "delayMinutes": 60,
  "subject": "You left items in your cart"
}
```

#### `GET /api/admin/v1/marketing/abandoned-cart-sequences/:id`

Get a sequence step by id.

#### `PATCH /api/admin/v1/marketing/abandoned-cart-sequences/:id`

Update a sequence step (including `active` toggle).

#### `POST /api/admin/v1/marketing/abandoned-cart-sequences/run`

Queue abandoned-cart sequence processing. Returns `{ queued: true }` with status 202.

---

### Reports

Shared query params (where relevant): `startDate`, `endDate` (ISO date `YYYY-MM-DD`), `limit` (default 20, max 100), `locale` (default shop locale), `currency` (ISO code, default the shop's currency).

Amounts are in cents of one currency, named in the response; orders in other currencies are left out, never added up. The overview's `byCurrency` has the figures for every currency with sales or refunds in the range. Days are UTC days, and both `startDate` and `endDate` are included; without `startDate` the range begins 30 days before its end.

Paid sales metrics use order statuses `confirmed`, `paid`, `fulfilled`, and `refunded`. Revenue is the order totals charged, before refunds, which count on the day they are made. Revenue by product or category adds up the order lines instead: before discounts and without shipping.

#### `GET /api/admin/v1/reports/overview`

Overview KPIs for the range: revenue, paid/total orders, tax, discounts, refunds, AOV, checkout conversion. `orderCount` and the checkout figures cover all currencies.

**Response:** `{ "overview": { ... } }`

#### `GET /api/admin/v1/reports/sales-over-time`

Daily buckets: orders, revenue, tax, discounts.

**Response:** `{ "currency": "USD", "salesOverTime": [ ... ] }`

#### `GET /api/admin/v1/reports/sales-by-product`

Top products by revenue (`limit`).

**Response:** `{ "currency": "USD", "salesByProduct": [ ... ] }`

#### `GET /api/admin/v1/reports/sales-by-category`

Revenue by category (`limit`, titles honor `locale`).

**Response:** `{ "currency": "USD", "salesByCategory": [ ... ] }`

#### `GET /api/admin/v1/reports/ops`

Operational metrics: abandoned checkouts and recent orders (date-ranged); low stock count + sample variants (current snapshot).

**Response:** `{ "ops": { "range", "asOf", "abandonedCheckouts", "recentOrders", "lowStock" } }`

#### `GET /api/admin/v1/reports/customers`

Customer analytics for the range: new customers, returning customers, paid orders split new vs returning, top customers by revenue. Returning customers ordered in the range and had at least two paid orders by its end.

Guest orders (no `customerId`) are excluded from order-based metrics.

**Response:** `{ "customers": { ... } }`

#### `GET /api/admin/v1/reports/inventory`

Snapshot inventory analytics: low stock, out of stock, stock value, by location.

Optional query: `threshold` (default 5). Date params are ignored.

**Response:** `{ "inventory": { ... } }`

#### `GET /api/admin/v1/reports/exports`

Scheduled export health: schedule counts, recent runs (no CSV body), failure rate in range.

**Response:** `{ "exports": { ... } }`

#### `GET /api/admin/v1/reports/dashboard`

Composed payload: overview, salesOverTime, salesByProduct, salesByCategory, and ops.

**Response:** `{ "report": { ... } }`

---

### Scheduled exports

An export runs by itself, first one day, week or month after it was created and then at the same time every period (`monthly` on the last day of shorter months). `nextRunAt` is the time of the next run. After each run, `recipientEmail` gets an email with a download link that needs an admin sign-in. The CSV of a run is kept for 90 days ([background-jobs.md](background-jobs.md)).

#### `GET /api/admin/v1/scheduled-exports`

List scheduled CSV exports with pagination. Also returns `exportTypes` and `exportSchedules`.

Query params: `page` (default 1), `limit` (default 50, max 100).

#### `POST /api/admin/v1/scheduled-exports`

Create a scheduled export.

**Body:**

```json
{
  "label": "Weekly orders",
  "exportType": "orders",
  "schedule": "weekly",
  "recipientEmail": "ops@example.com",
  "filters": { "startDate": "2026-01-01", "endDate": "2026-01-31" }
}
```

#### `GET /api/admin/v1/scheduled-exports/:id`

Get a scheduled export plus its recent runs.

#### `DELETE /api/admin/v1/scheduled-exports/:id`

Delete a scheduled export.

#### `POST /api/admin/v1/scheduled-exports/:id/run`

Queue an immediate run of a scheduled export.

#### `GET /api/admin/v1/export-runs/:id`

Get export run metadata. Pass `includeContent=true` to include the CSV payload (absent once it is older than 90 days).

---

### Other admin resources

Also registered (see route modules under `app/routes/api/admin/v1/`):

| Resource                             | Notes                       |
| ------------------------------------ | --------------------------- |
| `pages`, `menus`                     | CMS content                 |
| `channels`, `companies`, `quotes`    | Channels / B2B              |
| `gift-cards`, `loyalty`, `wishlists` | Engagement                  |
| `pos`, `subscriptions` (+ plans)     | POS / subscriptions         |
| `storage`                            | Storage provider status     |
| `media`, `media/:id`                 | Upload + get media metadata |
| `address-validation/*`               | Providers + validate        |
| `back-in-stock-subscriptions`        | Waitlist management         |
| Order/shipment PDF documents         | Invoice + packing slip      |

---

## Outbound webhooks

### Payload format

Every delivery is a `POST` with `Content-Type: application/json`:

```json
{
  "event": "order.created",
  "data": { ... },
  "timestamp": "2026-06-19T04:00:00.000Z"
}
```

### Signature verification

Each request carries two signatures, made with your subscription secret:

| Header                                  | HMAC-SHA256 of                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| `X-Bermooda-Signature: sha256=<hex>`    | The raw request body                                                                    |
| `X-Bermooda-Signature-V2: sha256=<hex>` | `X-Bermooda-Timestamp` (Unix seconds of this attempt), a `.`, then the raw request body |

Verify the second one and refuse old timestamps, so that a captured request cannot be sent to you again later:

```js
import { createHmac, timingSafeEqual } from 'crypto';

function isValid(secret, rawBody, headers) {
  const timestamp = headers['x-bermooda-timestamp'];
  const expected = Buffer.from(
    'sha256=' +
      createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex')
  );
  const actual = Buffer.from(headers['x-bermooda-signature-v2'] ?? '');
  const isRecent = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  return (
    isRecent &&
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}
```

Additional headers: `X-Bermooda-Event`, `X-Bermooda-Delivery` (delivery id for idempotency: a delivery can arrive more than once).

### Retry policy

A delivery succeeds when the endpoint answers with a `2xx` status within 30 seconds. Redirects are not followed and count as a failure. Failed deliveries are retried with exponential back-off, also across restarts of the shop:

| Attempt           | At least this long after the last |
| ----------------- | --------------------------------- |
| 1st retry         | 30 seconds                        |
| 2nd retry         | 2 minutes                         |
| 3rd retry         | 10 minutes                        |
| 4th retry         | 30 minutes                        |
| 5th retry (final) | 2 hours                           |

After the 5th retry (6 attempts) the delivery is marked `failed` and no further retries are made. Pausing a subscription also marks its waiting deliveries `failed` when they come up.

### Where deliveries may go

Deliveries only go to public addresses. `localhost`, private, link-local and other reserved ranges are refused when you save the URL, and again on every attempt for the address the host name resolves to. To deliver to a host on your own network, or to your machine during development, list it in the shop's environment:

```bash
# Comma-separated host names or IP addresses, without port
WEBHOOK_ALLOWED_PRIVATE_HOSTS=localhost,erp.internal
```

Deliveries connect directly. Behind an egress proxy (`NODE_USE_ENV_PROXY`), list the receiving hosts too: listed hosts use Node's own connection settings.

### Supported events

| Event                | Emitted when                                  |
| -------------------- | --------------------------------------------- |
| `order.created`      | A new order is placed                         |
| `order.confirmed`    | Payment confirmed, order moves to `confirmed` |
| `order.cancelled`    | Order cancelled                               |
| `shipment.created`   | A shipment is added to an order               |
| `shipment.shipped`   | Shipment marked as shipped                    |
| `shipment.delivered` | Shipment marked as delivered                  |
| `payment.succeeded`  | Payment provider webhook confirms success     |
| `payment.failed`     | Payment provider webhook reports failure      |
| `payment.refunded`   | A refund is created                           |

---

## GA status

This API is **buildable now** but not recommended for production use until W8 ships rate limiting, granular RBAC, and Postgres support. Track progress in the execution plan.
