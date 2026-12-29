# Plugin System

This document describes the bermooda plugin architecture and serves as the reference for developers building plugins.

---

## Table of Contents

1. [Overview](#overview)
2. [Package.json contract and runtime entry](#packagejson-contract-and-runtime-entry)
3. [API Reference](#api-reference)
4. [The ctx Object](#the-ctx-object)
5. [Event Hook Catalog](#event-hook-catalog)
6. [Plugin Data Storage](#plugin-data-storage)
7. [Admin Routes](#admin-routes)
8. [Storefront Routes](#storefront-routes)
9. [Plugin Blocks for Storefront Slots](#plugin-blocks-for-storefront-slots)
10. [Plugin Blocks for Admin Slots](#plugin-blocks-for-admin-slots)
11. [Building a Plugin (example)](#building-a-plugin-example)
12. [Plugin Folder Layout](#plugin-folder-layout)
13. [i18n](#i18n)
14. [Single-process enable state](#single-process-enable-state)
15. [Plugin npm dependencies](#plugin-npm-dependencies)
16. [Contract 2 (`remix/component`)](#contract-2-remixcomponent)
17. [Porting a React plugin](#porting-a-react-plugin)

---

## Overview

Plugins extend the bermooda platform without modifying core code. Each plugin is a self-contained directory under `app/plugins/<slug>/` where the folder name matches `package.json` `bermooda.slug`. Identity lives in `package.json`; runtime behavior lives in `index.server.js`.

The registered plugin `id` is always the full package name from `package.json` `name` (for example `@bermooda/plugin-meilisearch`). URLs use `bermooda.slug` (for example `/admin/plugins/meilisearch/*` and `/apps/meilisearch/*`). The slug must be lowercase hyphenated.

The plugin lifecycle is:

1. **Define runtime** — the plugin calls `definePlugin({ hooks, providers, blocks, ... })` at module load time to validate runtime behavior only.
2. **Discover** — at startup, the plugin engine lists the `app/plugins/<slug>/` folders that have an `index.server.js` and reads their `package.json` (runtime discovery with `fs` and `import()`, `#/core/extensions/discovery.server`; no build step). It checks `bermooda.engine` before it imports anything, so an incompatible plugin is logged and skipped without loading its code. It then imports `index.server.js`, verifies that the folder matches `bermooda.slug`, and merges package identity with the runtime export. Discovery finishes before `whenReady()` resolves; a duplicate slug, a folder without `package.json`, or a module that throws on import stops the server.
3. **Register** — `register(manifest)` adds the merged plugin manifest to the in-memory registry by full package id and indexes it by slug for URL dispatch.
4. **Enable** — `enable(pluginId)` wires hook handlers onto the event bus, registers providers from `manifest.providers`, and calls `onEnable(ctx)`. If `onEnable` throws, hooks/providers are unwound and `isEnabled` stays `false`. Admin toggles persist the `enabledPlugins` array using full package ids via `setPluginEnabledState()` and call `enable()` immediately; if live wiring fails, the Setting is rolled back.
5. **Disable** — `disable(pluginId)` calls `onDisable(ctx)`, unregisters providers, and removes hook handlers. Admin toggles use `setPluginEnabledState()` to update `enabledPlugins` and call `disable()` immediately.

In the admin plugins screen, toggling a plugin updates the persisted `enabledPlugins` array for startup and also calls `enable()` or `disable()` immediately so hooks, providers, and lifecycle callbacks are wired live without waiting for a restart.

**Bootstrap contract:** persisted plugins are enabled during async bootstrap (`enablePersistedPlugins` via `whenReady()` / `initializeAsync`). The server entry awaits readiness before handling requests so plugins are enabled before traffic. Enable state is in-memory per process — multi-instance deploys need a restart-on-toggle (or shared invalidation) so every instance matches `enabledPlugins`.

All plugin infrastructure lives in `app/core/plugins/index.server.js`.

---

## Package.json contract and runtime entry

Every plugin has a `package.json` for identity and display metadata:

```json
{
  "name": "@bermooda/my-plugin",
  "version": "1.0.0",
  "description": "Adds a custom integration.",
  "type": "module",
  "private": true,
  "bermooda": {
    "title": "My Plugin",
    "slug": "my-plugin",
    "engine": ">=1.0.0",
    "settings": [{ "key": "apiKey", "label": "API Key", "type": "password" }]
  }
}
```

### Field Reference

| Runtime field     | Source                     | Required | Description                                                                  |
| ----------------- | -------------------------- | -------- | ---------------------------------------------------------------------------- |
| `id`              | `name`                     | yes      | Full package name, including scope. This is the registry and persistence id. |
| `version`         | `version`                  | yes      | Plugin version. Semver recommended.                                          |
| `description`     | `description`              | no       | Short description shown in admin.                                            |
| `title`           | `bermooda.title`           | yes      | Human-readable display title shown in admin.                                 |
| `slug`            | `bermooda.slug`            | yes      | Lowercase hyphenated URL and folder key.                                     |
| `engine`          | `bermooda.engine`          | yes      | Semver range of compatible bermooda app versions (e.g. `>=1.0.0`).           |
| `contract`        | `bermooda.contract`        | UI only  | Component contract: `2` (`remix/component`). `1` (React) UI is skipped.      |
| `settings`        | `bermooda.settings`        | no       | Package-driven admin settings schema.                                        |
| `browserPackages` | `bermooda.browserPackages` | no       | npm packages the plugin's islands import in the browser.                     |

Rules:

- `id` is the full `package.json` `name`, such as `@bermooda/plugin-meilisearch`.
- `"type": "module"` is required. The shop's server runs plugin source with Node, which treats `.js` files in any other package as CommonJS; a plugin without it stops the server at startup with an error that names its `package.json`.
- `bermooda.slug` must match `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- URLs use slug, not id: `/admin/plugins/<slug>/*` and `/apps/<slug>/*`.
- Bundled folders use `app/plugins/<slug>/`; the folder name must equal `bermooda.slug`.
- `enabledPlugins` and plugin data namespaces store full package ids.
- `bermooda.engine` is checked against the shop root `package.json` `version`. The bermooda CLI rejects install/update when incompatible; at runtime, discovery logs and soft-skips incompatible plugins instead of failing startup.
- `bermooda.contract` says how the plugin's UI (`blocks`, admin and storefront route `Component`s) is written: `1` for React (what a plugin without the field is), `2` for `remix/component`. Any other value makes the package malformed. It only matters for plugins with UI: **server-only plugins** (hooks, providers, settings, such as `@bermooda/plugin-resend`) **need no field** and keep working through the [Remix v3 migration](upgrading/remix-v3.md). Discovery skips a contract-1 plugin that has UI (route files under `admin/` or `storefront/`, or `blocks`) and logs why. See [Porting a React plugin](#porting-a-react-plugin).
- `bermooda.browserPackages` lists the npm packages (installed in the plugin's `node_modules`) that its storefront islands import in the browser; the asset server serves no others.
- Malformed packages (bad `package.json` identity, folder/slug mismatch, invalid runtime manifest) are logged (`Skipping malformed plugin`) and skipped, same as themes. A plugin folder without `package.json` and duplicate slugs still throw at startup.
- `adminRoutes` and `storefrontRoutes` do not belong in package metadata. Route presence is discovered from `admin/routes` and `storefront/routes` files.

Runtime behavior is declared in `index.server.js`:

```js
import { defineHooks, definePlugin } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  hooks: defineHooks({
    'order.created': handleOrderCreated,
  }),
  providers: {
    // optional provider specs
  },
  blocks: {
    // optional storefront/admin slot components
  },
  onEnable: async (ctx) => {
    // optional startup work
  },
  onDisable: async (ctx) => {
    // optional cleanup work
  },
});

export default pluginManifest;
```

Discovery merges `package.json` identity with this runtime export before registration. `definePlugin()` validates runtime only; it does not accept or validate identity fields.

### Imports

Inside a plugin package (`app/plugins/<slug>/`):

- Import **sibling plugin modules** with **relative** paths (for example `./provider/index.server`, `../data/index.server`, `./package.json`).
- Import **core app modules** with the `#/…` alias (for example `#/core/plugins/index.server`, `#/utils/logger.server`).
- Outside plugins, the core app and routes continue to load plugins via `#/plugins/<slug>/…`.

Oxlint enforces the sibling-import rule with `no-restricted-imports` on `app/plugins/**`.

---

## API Reference

All functions are exported from `app/core/plugins/index.server.js`. Import with the `#/core/plugins/index.server` alias.

### `definePlugin(runtime)`

Validates plugin runtime configuration and returns it unchanged. Identity comes from sibling `package.json`, so do not pass `id`, `title`, `name`, `version`, or `slug` here.

```js
import { definePlugin } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  providers: {
    // provider specs
  },
});
```

**Throws:** `Error` if runtime is not an object or if `providers` contains invalid provider specs.

---

### `defineHooks(hookMap)`

Validates that every value in the hook map is a function, then returns the map. Use this when declaring the runtime `hooks` field.

```js
import { defineHooks } from '#/core/plugins/index.server';

const hooks = defineHooks({
  'order.created': async (payload) => {
    /* ... */
  },
  'customer.registered': async (payload) => {
    /* ... */
  },
});
```

**Throws:** `Error` if any handler is not a function.

Hook handlers receive the event payload as their only argument. They do not receive `ctx` — if a handler needs access to core services it must import them directly (see [sample plugin](#sample-plugin-walkthrough) for a concrete example).

---

### `defineProvider(type, spec)`

Creates a typed provider spec object. Returns `{ type, ...spec }`.

```js
import { defineProvider } from '#/core/plugins/index.server';

const myPaymentProvider = defineProvider('payment', {
  name: 'My Payment Gateway',
  charge: async ({ amountCents, currency, token }) => {
    /* ... */
  },
  refund: async ({ chargeId, amountCents }) => {
    /* ... */
  },
});
```

For `payment`, `shipping`, `tax`, `address_validation`, and `email`, the `spec` object is the provider implementation that will be registered into the matching registry.

```js
providers: {
  my_gateway: defineProvider('payment', {
    name: 'My Gateway',
    createCheckoutSession: async ({ cart, successUrl, cancelUrl }) => {
      /* ... */
    },
    verifyWebhook: async (request) => {
      /* ... */
    },
    handleWebhookEvent: async (event) => {
      /* ... */
    },
    // Returns { refundId, status }. Send idempotencyKey to the gateway: a retry
    // after a lost answer has the same one and must not refund twice. When the
    // gateway refuses, throw an error with its 4xx `status`; any other error
    // means that the refund may have been made.
    createRefund: async ({
      paymentIntentId,
      amountCents,
      currency,
      reason,
      idempotencyKey,
    }) => {
      /* ... */
    },
  }),
};
```

A payment provider's webhooks arrive at `POST /webhooks/<provider id>`:

- `verifyWebhook` returns `{ event, rawBody }` and must throw when the request is not proven to come from the provider: whatever it accepts can mark orders paid.
- `handleWebhookEvent` returns `{ type: 'payment.succeeded', orderId, amount, currency, paymentIntentId }`, `{ type: 'payment.failed', orderId }` or `{ type: 'payment.other' }`. Return `amount` (stored cents, `minorUnitsToCents` in `#/core/currency/format.js`) with its `currency`, and the order is confirmed only when both match its total. `paymentIntentId` is stored on the order and passed to `createRefund`.
- An error it throws answers `500` and releases the event, so the provider's retry is handled again. Make it safe to repeat.

Send the shopper to `successUrl` exactly as given. It has a query string (the
key that opens the order's confirmation page), so add parameters with
`new URL(successUrl).searchParams`, not by appending `?…`.
The built-in default transport is **Nodemailer (SMTP)** via `email.smtp` in
`bermooda.config.js` (Nodemailer defaults when omitted). Custom / ESP transports
implement `send({ from, to, subject, html, text? })`. First-party ESP plugins
(`@bermooda/plugin-resend`, `@bermooda/plugin-sendgrid`,
`@bermooda/plugin-aws-ses`) install under `app/plugins/{resend,sendgrid,aws-ses}/`.
Only one email-provider plugin can be active: enabling another under
**Admin → Plugins → Email providers** automatically deactivates the previous one
and replaces Nodemailer until the plugin is disabled.

```js
import { definePlugin, defineProvider } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  providers: {
    postmark: defineProvider('email', {
      name: 'Postmark',
      async send({ from, to, subject, html, text }) {
        // Call your ESP API with the already-rendered HTML.
        return { success: true };
      },
    }),
  },
});
```

The email registry lives in `#/libs/email`. Nodemailer SMTP settings live in
`bermooda.config.js`; ESP plugin credentials stay in plugin settings (or env
where a plugin documents that).

For `search`, pass the search implementation as `spec.provider`. Set `isDefault: true` if the plugin should become the active default search provider while enabled:

```js
import { definePlugin, defineProvider } from '#/core/plugins/index.server';

import { meilisearchProvider } from './provider/index.server';

export const pluginManifest = definePlugin({
  providers: {
    meilisearch: defineProvider('search', {
      provider: meilisearchProvider,
      isDefault: true,
    }),
  },
});
```

**Parameters:**

- `type` — must be one of `'payment'`, `'shipping'`, `'tax'`, `'search'`, `'address_validation'`, or `'email'`.
- `spec` — object with provider-specific fields.

**Throws:** `Error` if `type` is not one of the valid values, or if `spec` is not an object.

---

### `defineProviders(providerMap)`

Validates a `providers` map and returns it unchanged. Each value must be a provider spec created with `defineProvider()`.

```js
import {
  definePlugin,
  defineProvider,
  defineProviders,
} from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  providers: defineProviders({
    my_gateway: defineProvider('payment', {
      name: 'My Gateway',
      createCheckoutSession: async () => {
        /* ... */
      },
    }),
  }),
});
```

Use this when you want explicit validation of the entire provider map at declaration time. `definePlugin()` also validates the `providers` field when present.

---

### `register(manifest)`

Adds a fully merged manifest to the in-memory plugin registry. Registration validates package identity (`id`, `title`, `version`, `slug`) plus runtime fields and indexes the plugin by both id and slug.

```js
import { mergeExtensionPackage } from '#/core/extensions/package-meta';
import { register } from '#/core/plugins/index.server';

import runtime from '#/plugins/my-plugin/index.server';
import pkg from '#/plugins/my-plugin/package.json';

register(mergeExtensionPackage(pkg, runtime));
```

Calling `register()` does not enable the plugin or wire any handlers. Call `enable()` separately to activate the plugin.

---

### `enable(pluginId)`

Enables a registered plugin in-process. This is an async function that:

1. Registers all hook handlers from `manifest.hooks` onto the event bus via `on(event, handler)`.
2. Registers all providers from `manifest.providers` into the matching core provider registries.
3. Calls `manifest.onEnable(ctx)` if defined.
4. Sets `isEnabled` to `true` only after `onEnable` succeeds.

If `onEnable` (or any earlier step) throws, hooks and providers are **unwound**, `isEnabled` stays `false`, and the error is rethrown.

```js
import { enable } from '#/core/plugins/index.server';

await enable('@bermooda/my-plugin');
```

**Throws:** `Error` if the plugin is not in the registry, or if `onEnable` / wiring fails.

If the plugin is already enabled, `enable()` returns immediately without re-registering hooks/providers or calling `onEnable` again.

Admin UI toggles should call `setPluginEnabledState(pluginId, true)` with the full package id instead of `enable()` directly so the `enabledPlugins` setting stays in sync.

---

### `disable(pluginId)`

Disables a registered plugin in-process. This is an async function that:

1. Calls `manifest.onDisable(ctx)` if defined.
2. Unregisters all providers previously registered from `manifest.providers`. Search providers that temporarily became the default restore the previous default provider automatically.
3. Removes all hook handlers from the event bus via `off(event, handler)` and clears the handlers map.

```js
import { disable } from '#/core/plugins/index.server';

await disable('@bermooda/my-plugin');
```

**Throws:** `Error` if the plugin is not in the registry.

Admin UI toggles should call `setPluginEnabledState(pluginId, false)` with the full package id instead of `disable()` directly so the `enabledPlugins` setting stays in sync.

---

### `setPluginEnabledState(pluginId, enabled)`

Persists the plugin in the `enabledPlugins` setting array and wires or unwires the plugin live by calling `enable()` or `disable()`. If live wiring fails, the Setting is rolled back to the previous `enabledPlugins` value (and a partial enable is unwound so persistence and in-memory state stay aligned). Also busts the `i18n:` cache prefix.

```js
import { setPluginEnabledState } from '#/core/plugins/index.server';

await setPluginEnabledState('@bermooda/my-plugin', true);
await setPluginEnabledState('@bermooda/my-plugin', false);
```

---

### `listRegisteredPlugins()`

Returns all registered plugin manifests from the in-memory registry.

```js
import { listRegisteredPlugins } from '#/core/plugins/index.server';

const plugins = listRegisteredPlugins();
```

---

### `getRegisteredPlugin(pluginId)`

Returns a registered plugin manifest by id, or `null`.

---

### `getEnabledPluginIds()` / `isPluginEnabled(pluginId)`

Read helpers for the persisted `enabledPlugins` setting array. The setting stores full package ids, such as `@bermooda/plugin-meilisearch`.

---

### `loadPluginSettings(manifest)` / `savePluginSettings(pluginId, manifest, formData)`

Load and persist package-driven plugin settings stored under `plugin.<pluginId>.<key>`, where `pluginId` is the full package id.

Setting field types: `text`, `select`, `toggle`, and `password`. Password values are encrypted at rest with AES-256-GCM (key derived from `BETTER_AUTH_SECRET`) and redacted when loaded for admin/API display. Leaving a password field blank on save keeps the existing value. Providers should read secrets with `getPluginSettingSecret(pluginId, key)` from `#/core/plugins/settings.server`.

---

### `setPluginOrder(orderedIds)`

Persist the full plugin display order. `orderedIds` must be a permutation of all registered plugin ids.

---

### `resolvePluginAdminRoute(pluginId, path)`

Resolves an admin route descriptor for a plugin folder slug using the splat path relative to `/admin/plugins/<slug>/`.

### `resolvePluginStorefrontRoute(pluginId, path)`

Resolves a storefront route descriptor for a plugin folder slug using the splat path relative to `/apps/<slug>/`.

---

## The ctx Object

`ctx` is passed to `onEnable` and `onDisable` lifecycle hooks. Plugins that need access to platform services in these hooks receive it as the first argument.

```js
{
  db,          // Drizzle database — deprecated escape hatch; prefer domain APIs
  settings,    // get/set (global) + getPluginSetting/setPluginSetting (namespaced)
  plugin,      // namespaced PluginData store — prefer this for KV state
  logger,      // Pino logger scoped to this plugin
  queue,       // background job queue
  emit,        // event bus emit function
  t,           // i18n translation function
}
```

**Isolation guidance**

- Prefer `ctx.plugin` (`PluginData`) for plugin-owned state.
- Prefer `ctx.settings.getPluginSetting` / `setPluginSetting` or package-driven helpers in `#/core/plugins/settings.server` (`loadPluginSettings`, `getPluginSettingValue`, `getPluginSettingSecret`) over unnamespaced `ctx.settings.get/set`.
- Prefer domain APIs in `app/core/*` over raw database queries.
- Avoid `ctx.db` except as a last resort (see below). Oxlint also blocks direct `#/libs/db` and `drizzle-orm` imports inside `app/plugins/**`.

### `ctx.db`

The app's Drizzle database (`db` from `#/libs/db/index.server.js`; [database.md](database.md)). This is a **deprecated escape hatch** — prefer domain APIs in `app/core/*` and namespaced `ctx.plugin` storage. Raw database access bypasses domain invariants (stock, totals, fulfillment status, etc.) and can leave the shop inconsistent.

Use `ctx.db` only when no domain API covers the read/write you need (for example ad-hoc reporting queries). Do not mutate orders, inventory, or payments through `ctx.db` directly. Read with relational queries (`ctx.db.query.order.findMany({ where, with })`).

In v1, plugins cannot define their own tables. All plugin-specific persistence must go through `ctx.plugin` (see [Plugin Data Storage](#plugin-data-storage)).

---

### `ctx.settings`

Access to the platform `Setting` table (TTL-cached reads). Prefer the
namespaced helpers so keys stay under `plugin.<pluginId>.*`:

```js
const apiKey = await ctx.settings.getPluginSetting('apiKey');
await ctx.settings.setPluginSetting('apiKey', '…');

// Global (unnamespaced) — avoid for plugin-owned config
const value = await ctx.settings.get('my-setting-key');
await ctx.settings.set('my-setting-key', 'some-value');
```

Declared admin settings also use `#/core/plugins/settings.server`
(`loadPluginSettings`, `getPluginSettingValue`, `getPluginSettingSecret`).
Do not collide with core keys such as `enabledPlugins` or `activeTheme`.

---

### `ctx.plugin`

Namespaced key-value storage scoped to this plugin. All reads and writes target the `PluginData` table, keyed by `pluginId` and `key`. Values are automatically JSON-serialized on write and deserialized on read.

```js
const data = await ctx.plugin.get('myKey'); // returns parsed value or null
await ctx.plugin.set('myKey', { count: 42 }); // upserts, serializes to JSON
await ctx.plugin.delete('myKey'); // deletes the row
```

See [Plugin Data Storage](#plugin-data-storage) for full details.

---

### `ctx.logger`

A [Pino](https://getpino.io/) logger pre-configured with `{ plugin: pluginId }` in the child context. Use this instead of a bare `console.log`.

```js
ctx.logger.info({ orderId }, 'Processing order');
ctx.logger.error({ err }, 'Something went wrong');
```

---

### `ctx.queue`

Enqueues a background job onto the real LiteQuu queue (`#/libs/queue.server`). `buildCtx` wraps `queue.createJob` / `add`; `enqueue` is an alias of `add`.

```js
ctx.queue.enqueue('send-welcome-email', { customerId, email });
// or
ctx.queue.add('send-welcome-email', { customerId, email });
```

Jobs are persisted (SQLite via `QUEUE_DATABASE_PATH` by default) and processed by registered LiteQuu workers. Register a processor with `defineQueueJob` from `#/libs/queue.server` (or an existing core job) before enqueueing custom job names.

---

### `ctx.emit`

Queues a domain event via `queueEmit` (`#/core/events/job.server`). Plugins can emit custom events that other plugins (or core) can listen to.

```js
ctx.emit('my-plugin.something-happened', { data });
```

Use a namespaced event name (prefixed with your plugin id) to avoid collisions with platform events.

---

### `ctx.t`

An i18n translation function backed by the default-locale message catalog. Accepts a translation key and optional interpolation params.

```js
const label = ctx.t('myPlugin.admin.title');
const greeting = ctx.t('myPlugin.welcome', { name: 'Ada' });
```

Translation keys are contributed via your plugin's `i18n/en.json` file (see [Plugin Folder Layout](#plugin-folder-layout)).

---

## Event Hook Catalog

These are the core platform events that bermooda emits today. Declare handlers in the runtime `hooks` field using `defineHooks()`.

### Post-action hooks

These events fire after the underlying domain work has happened. Callers enqueue with `queueEmit` from `#/core/events/job.server` (LiteQuu `domain_event` job); the job imports `dispatchHandlers` and runs subscribers asynchronously and fault-tolerantly after enqueue (if a handler throws, the job logs the error, sends an alert, and the remaining handlers still run). This is durable enqueue, not only in-process fire-and-forget. Post-hooks do not receive `ctx`; they receive only the payload.

#### Orders and checkout

| Event                | Payload fields                                                                                                                                                          | Description                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `checkout.started`   | `sessionId`, `cartId`, `customerId`, `email`                                                                                                                            | Fired after a checkout session is created and the cart is locked.                 |
| `checkout.completed` | `orderId`, `orderNumber`, `checkoutSessionId`, `customerId`, `email`, `status`, `subtotalCents`, `shippingCents`, `taxCents`, `discountCents`, `totalCents`, `currency` | Fired after `placeOrder()` succeeds and the checkout session is marked completed. |
| `order.created`      | `orderId`, `orderNumber`, `checkoutSessionId`, `customerId`, `email`, `status`, `subtotalCents`, `shippingCents`, `taxCents`, `discountCents`, `totalCents`, `currency` | Fired after an order is placed successfully.                                      |
| `order.confirmed`    | `orderId`, `orderNumber`                                                                                                                                                | Fired when a successful payment webhook confirms an order.                        |
| `order.updated`      | `orderId`, `previousStatus`, `status`                                                                                                                                   | Fired when `updateOrderStatus()` changes an order status value.                   |
| `order.fulfilled`    | `orderId`, `status`                                                                                                                                                     | Fired when fulfillment sync transitions an order to `fulfilled`.                  |
| `order.cancelled`    | `orderId`, `orderNumber`                                                                                                                                                | Fired after an order is cancelled.                                                |
| `order.returned`     | `returnId`, `orderId`                                                                                                                                                   | Fired after a return is received and the order is marked as returned.             |

#### Cart, customer, and catalog

| Event                 | Payload fields                                                   | Description                                                                                                       |
| --------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `cart.created`        | `cartId`, `token`, `currency`, `customerId`, `expiresAt`         | Fired after a new cart is created.                                                                                |
| `cart.itemAdded`      | `cartId`, `variantId`, `quantity`, `lineId`                      | Fired after a line is created or incremented in a cart.                                                           |
| `cart.itemRemoved`    | `cartId`, `lineId`                                               | Fired after a cart line is removed.                                                                               |
| `cart.updated`        | `cartId`, `lineId`, `quantity`                                   | Fired after a cart line quantity is updated to a positive value.                                                  |
| `cart.abandoned`      | `cartId`, `token`, `email`, `currency`, `lineCount`, `updatedAt` | Fired when the abandoned-cart job decides a reminder sequence should run. `updatedAt` is an ISO timestamp string. |
| `customer.registered` | `customerId`, `email`, `name`                                    | Fired after Better Auth creates a new customer account row.                                                       |
| `product.created`     | `productId`                                                      | Fired after a product record is created.                                                                          |
| `product.updated`     | `productId`                                                      | Fired after a product record is updated.                                                                          |
| `product.deleted`     | `productId`                                                      | Fired after a product record is deleted.                                                                          |

#### Fulfillment, payments, returns, and inventory

| Event                 | Payload fields                                                      | Description                                                                                                                     |
| --------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `shipment.created`    | `shipmentId`, `orderId`                                             | Fired after a shipment record is created.                                                                                       |
| `shipment.shipped`    | `shipmentId`, `orderId`, `carrier`, `trackingNumber`, `trackingUrl` | Fired after a shipment is marked shipped.                                                                                       |
| `shipment.delivered`  | `shipmentId`, `orderId`                                             | Fired after a shipment is marked delivered.                                                                                     |
| `payment.succeeded`   | `type`, `orderId`, `amount`, `currency`, `paymentIntentId`          | Normalized payment-provider webhook event for a successful payment. `amount` is in stored cents. All but `type` can be missing. |
| `payment.failed`      | `type`, `orderId`                                                   | Normalized payment-provider webhook event for a failed or expired payment.                                                      |
| `payment.other`       | `type`                                                              | Plugin-facing catch-all for unhandled payment-provider webhook event types.                                                     |
| `payment.refunded`    | `refundId`, `orderId`, `amountCents`                                | Fired after a refund record is created.                                                                                         |
| `return.requested`    | `returnId`, `orderId`, `customerId`                                 | Fired after a return request is created.                                                                                        |
| `return.approved`     | `returnId`, `orderId`, `resolution`                                 | Fired after a return request is approved.                                                                                       |
| `return.received`     | `returnId`, `orderId`                                               | Fired after returned inventory is received.                                                                                     |
| `return.completed`    | `returnId`, `orderId`, `resolution`, `amountCents`                  | Fired after a return is completed as refund, store credit, or exchange.                                                         |
| `return.cancelled`    | `returnId`, `orderId`                                               | Fired after a return request is cancelled.                                                                                      |
| `inventory.restocked` | `variantId`                                                         | Fired when inventory for a variant goes from out-of-stock to in-stock.                                                          |

Events intentionally not emitted today:

- `customer.loggedIn` — skipped for now to avoid a noisy auth event surface.
- `product.viewed` — skipped for now; page-view analytics should use a separate analytics/event stream instead of the domain event bus.

Hook handlers are plain async functions. They receive the payload as their only argument:

```js
hooks: defineHooks({
  'order.updated': async ({ orderId, previousStatus, status }) => {
    // handle the event
  },
  'customer.registered': async ({ customerId, email, name }) => {
    // handle the event
  },
}),
```

Handlers are invoked by the domain-event job worker after `queueEmit` enqueues. Completion order is not guaranteed. If a post-hook handler throws, the error is logged and sent to the shop's alert provider; it does not affect other handlers or the original caller, and the event is not retried.

The job waits for the promise a handler returns, for up to 30 seconds, and a server shutdown waits for the job. Return (or `await`) everything the handler does, so that it is not cut off, and move work that takes longer or needs retries to a job of its own ([`ctx.queue`](#ctxqueue)): other queue jobs wait while a handler runs. See [background-jobs.md](background-jobs.md).

### Before-hooks (blocking filters)

Before-hooks let a plugin **veto** a domain action before any database write occurs. Unlike post-hooks, `emitBefore` is **request-path blocking and fail-closed** — it awaits all handlers on the critical path and does not go through the queue. Register them in the runtime `hooks` field using keys that start with `before.`:

```js
import { defineHooks, definePlugin, deny } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  hooks: defineHooks({
    'before.shipment.ship': async ({ orderId, order }) => {
      if (order.status === 'on_hold') {
        deny('Order is on hold and cannot be shipped.', { code: 'FRAUD_HOLD' });
      }
    },
    'order.created': async (payload) => {
      // post-hook — unchanged
    },
  }),
});
```

**Contract:**

| Aspect      | Behavior                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Allow       | Return normally (return value ignored in MVP).                                                                                               |
| Block       | Call `deny(reason, { code })` — or throw any error (fail-closed).                                                                            |
| Dispatch    | Handlers run **in parallel**; `emitBefore` still **awaits all** before returning. Every handler runs even if another fails.                  |
| Errors      | Fail-closed: if any handler throws, the action aborts. Prefers the first-registered `HookAbortError`, else the first-registered plain error. |
| Performance | Filters run on the request critical path before the transaction — keep them fast and avoid mutating the shared payload.                      |

Import `deny`, `emitBefore`, `HookAbortError`, and `isHookAbort` from `#/core/plugins/index.server` (re-exported from the event bus).

When a plugin vetoes an action, core surfaces `HookAbortError.reason` to merchants. Admin API routes return `422` with `{ error, code, blockedBy }`. A veto is a business decision, not an operational error — it is not sent through `handleError` / `sendErrorAlert`.

#### Before-hook catalog

| Event                     | Payload                                              | Blocks                              |
| ------------------------- | ---------------------------------------------------- | ----------------------------------- |
| `before.shipment.create`  | `{ orderId, order, data }`                           | Creating a shipment record          |
| `before.shipment.ship`    | `{ shipmentId, orderId, shipment, order, data }`     | Marking a shipment shipped          |
| `before.shipment.deliver` | `{ shipmentId, orderId, shipment }`                  | Marking a shipment delivered        |
| `before.order.place`      | `{ checkoutSessionId, session, cart, totals }`       | Order creation at checkout          |
| `before.order.cancel`     | `{ orderId, order }`                                 | Cancelling an order                 |
| `before.refund.create`    | `{ orderId, order, amountCents, reason }`            | Issuing a refund                    |
| `before.checkout.advance` | `{ sessionId, session, fromStep, toStep, stepData }` | Advancing to the next checkout step |

Reserved error codes (plugins may define their own): `HOOK_BLOCKED` (default), `FRAUD_HOLD`, `INVENTORY_HOLD`, `REFUND_POLICY`, `ADDRESS_INVALID`, `COMPLIANCE_HOLD`.

See [`docs/before-hooks-plan.md`](./before-hooks-plan.md) for design rationale. Plugins can call `deny()` from a `before.*` hook to block the action (for example holding fulfillment until review).

**Note:** Hook handlers do not receive `ctx`. If a handler needs database access or other services, import them directly at the top of your `index.server.js` file.

---

## Plugin Data Storage

Plugins have access to a namespaced key-value store backed by the `PluginData` database table.

The table schema has a composite unique constraint on `(pluginId, key)`. This means two different plugins can use the same key name without conflict, and reads/writes for one plugin can never touch another plugin's data.

Values are stored as JSON strings. `ctx.plugin.set()` serializes with `JSON.stringify` before writing, and `ctx.plugin.get()` parses with `JSON.parse` on read. If parsing fails (for example if the stored value is a raw string), `get()` returns the raw string value.

```js
// Store a structured object
await ctx.plugin.set('config', { apiKey: 'abc123', endpoint: 'https://...' });

// Read it back — returns the parsed object
const config = await ctx.plugin.get('config');

// Append to a list (common pattern for event log plugins)
const existing = (await ctx.plugin.get('events')) ?? [];
const updated = [newEvent, ...existing].slice(0, 100);
await ctx.plugin.set('events', updated);

// Remove a key
await ctx.plugin.delete('config');
```

In v1, `PluginData` is the only storage mechanism plugins have. Plugins cannot define custom tables. If you need relational storage or more complex queries, you must serialize your data structures into the `value` column.

---

## Admin Routes

A plugin that includes `admin/routes/index.server.js` gets a dedicated admin page mounted at `/admin/plugins/<slug>/*`. The `<slug>` segment is `bermooda.slug`, not the full package id.

**Enable policy:** the admin dispatcher does **not** check whether the plugin is enabled. Admin UI stays reachable for configuration even when the plugin is disabled.

**Permissions:** opening a plugin's admin pages takes the `plugins:read` permission, posting to them (the settings form or your `action`) `plugins:write`. Staff have only the first by default, so do not change anything in a `loader`. See [staff permissions](auth.md#staff-permissions).

`admin/routes/index.server.js` exports the route descriptors, each with its `Component` and optional `loader` and `action`:

```js
{
  path: '',              // string — path relative to /admin/plugins/<slug>/
  loader: async () => { /* return data */ },  // optional
  action: async ({ request, params }) => { /* mutate */ },  // optional
  Component: MyAdminPage,                     // remix/component component
}
```

A plugin may still keep its components in `admin/routes.client.js` (descriptors with `path` and `Component`): at startup the registry (`#/core/plugins/routes`) gives each server descriptor the `Component` of the client descriptor with the same path, which wins over one in `index.server.js`. A path that only `routes.client.js` lists is not served.

Paths may use `:param` segments and a trailing `*` splat (captured as `params.splat`). Exact paths win over patterns; otherwise the first registered matching pattern wins. Matched params are merged into `params` when the dispatcher calls `loader` / `action`.

**A Remix page.** The dispatcher runs `loader`, then renders the `Component` in the admin with `{ loaderData, actionData, params }`, so its islands (`clientEntry` modules in a `public/` folder, for example `admin/public/`) hydrate. `params` has `pluginId`, the rest of the path as `*`, and the route's own params. A POST that is not the settings form (`intent=save-settings`) runs `action`: a `Response` (a redirect, say) passes through, and other data re-renders the page with it as `actionData`. A `Response` from `loader` passes through too. A component that throws or renders nothing is left out and logged (`Plugin UI failed to render`), so a plugin cannot break the page.

Example routes file (`admin/routes/index.server.js`):

```js
import { readPluginData } from '#/core/plugins/data/index.server';

import { MyAdminPage } from '../my-admin-page';

export const routes = [
  {
    path: '',
    Component: MyAdminPage,
    async loader() {
      return { items: await readPluginData('my-plugin', 'items', []) };
    },
    async action({ request }) {
      const formData = await request.formData();
      // persist mutation…
      return { ok: true };
    },
  },
];
```

```jsx
// admin/my-admin-page.jsx
/** @param {import('remix/component').Handle<{ loaderData: { items: object[] } }>} handle */
export function MyAdminPage(handle) {
  return () => {
    const { items } = handle.props.loaderData ?? { items: [] };
    return <div>{/* render items */}</div>;
  };
}
```

The `loader` function runs on the server before the component renders. Components receive loader data via the `loaderData` prop. The dispatcher `action` resolves the same route descriptor and invokes `descriptor.action` when present; otherwise it responds with `405 Method Not Allowed`.

The dispatcher resolves admin pages with `resolvePluginAdminRoute(pluginSlug, params['*'])`. Route presence comes from the files, found at startup; do not add `adminRoutes` to package metadata.

---

## Storefront Routes

A plugin that includes `storefront/routes/index.server.js` gets a dedicated storefront page mounted at `/apps/<slug>/*`. The `<slug>` segment is `bermooda.slug`.

**Enable policy:** `/apps/:pluginId/*` requires the plugin to be **enabled** (loader and action). Disabled or unknown plugins return 404. This differs from the admin dispatcher, which stays reachable for config while disabled.

**Cross-origin posts:** a browser POST to `/apps/<slug>/*` (or any other shop URL) from another site gets `403` before the plugin's `action` runs ([docs/auth.md](auth.md#cross-origin-requests-csrf)). Server-to-server callbacks (no `Sec-Fetch-Site` or `Origin` header) are not affected. A provider that returns the shopper to the plugin with a cross-site form POST needs a GET return URL; payment and carrier webhooks belong at `/webhooks/:provider`.

Storefront routes have the same descriptors as admin routes (a `Component` from `storefront/routes.client.js`, merged by path, still wins):

```js
{
  path: '',              // string — path relative to /apps/<slug>/
  loader: async () => { /* return data */ },  // optional
  action: async ({ request, params }) => { /* mutate */ },  // optional
  Component: MyComponent,                     // required
}
```

Paths may use `:param` segments and a trailing `*` splat (captured as `params.splat`). Exact paths win over patterns; otherwise the first registered matching pattern wins. Matched params are merged into `params` when the dispatcher calls `loader` / `action`.

The storefront dispatcher (`app/routes/storefront/apps/$pluginId.js`):

- uses `params['*']` as the splat path
- requires the plugin to be registered **and enabled** (loader and action)
- resolves the route with `resolvePluginStorefrontRoute(pluginSlug, params['*'])` (`#/core/plugins/routes`)
- runs the descriptor `loader` on the server when present
- runs the descriptor `action` on POST/mutations when present; otherwise `405 Method Not Allowed`
- renders `Component` on the server with `{ loaderData, actionData, params }`: after a POST whose `action` returns data (not a `Response`), the page re-renders with it as `actionData`
- wraps the rendered page in the active theme `Layout` when available

The page is a storefront page: islands (`clientEntry` modules in a `public/` folder) hydrate, and components can read the request with the storefront SDK (`getStorefront(handle)`, `getT(handle)`, … from `#/core/storefront/sdk`). An inline `<script>` or `<style>` needs `nonce={getNonce(handle)}` (the page's Content Security Policy; see [themes.md](themes.md)).

Example routes file (`storefront/routes/index.server.js`):

```js
import { AnalyticsPage } from '../analytics-page';

export const routes = [{ path: '', Component: AnalyticsPage }];
```

Example URL:

```txt
/apps/my-plugin/
```

---

## Plugin Blocks for Storefront Slots

Plugins can inject UI components into named slots in the storefront theme. Each slot is a well-known insertion point that the active theme renders at a specific location on the page.

### Available Slots

| Slot name                  | Location                                       |
| -------------------------- | ---------------------------------------------- |
| `home.hero`                | Home page — inside the hero section            |
| `home.featured`            | Home page — featured products area             |
| `product.afterDescription` | Product page — below the product description   |
| `product.sidebar`          | Product page — sidebar area                    |
| `category.top`             | Category listing page — above the product grid |
| `cart.summary`             | Cart page — order summary area                 |
| `checkout.afterPayment`    | Checkout flow — below the payment form         |
| `account.dashboard`        | Customer account dashboard                     |
| `layout.header`            | Global layout — inside the header              |
| `layout.footer`            | Global layout — inside the footer              |

### Contributing a Block

**Source of truth:** runtime only reads `manifest.blocks` (components imported and listed in `index.server.js`). Files under `blocks/` are **not** auto-discovered — omitting a block from the manifest means it never renders, even if the file exists.

Create a `.jsx` file under your plugin's `blocks/` directory using lowercase, hyphenated paths. Mirror each dotted segment of the slot name as its own directory segment, then use a hyphenated leaf file (for example slot `product.afterDescription` → `blocks/product/after-description.jsx`):

```
app/plugins/my-plugin/blocks/product/after-description.jsx
```

Register it explicitly in `index.server.js`:

```js
import ProductAfterDescriptionBlock from './blocks/product/after-description';

export const pluginManifest = definePlugin({
  blocks: {
    'product.afterDescription': ProductAfterDescriptionBlock,
  },
});
```

The file must have a default export that is a `remix/component` component. The component receives slot-specific props (for example `product` on product page slots):

```jsx
/** @param {import('remix/component').Handle<{ product?: object }>} handle */
export default function ProductAfterDescriptionBlock(handle) {
  return () => {
    const { product } = handle.props;
    if (!product) return null;
    return <div>{/* rendered below the product description */}</div>;
  };
}
```

Blocks render on the server with the page; an island inside a block hydrates like any storefront island. Pages load blocks with `getSlotBlocks(slotName)` from `app/core/themes/index.server.js` and the theme renders them with `SlotBlocks` from the storefront SDK. Blocks only render when the plugin is enabled; order follows `pluginOrder ∩ enabledPlugins`.

---

## Plugin Blocks for Admin Slots

Plugins can inject UI components into named slots in admin views. Each slot is a well-known insertion point that core admin routes render at a specific location on the page.

Admin and storefront slots share the same manifest `blocks` map — use distinct slot names for each surface.

### Available Slots

| Slot name           | Location                                     |
| ------------------- | -------------------------------------------- |
| `dashboard.widgets` | Admin dashboard — below KPI tiles            |
| `order.detail`      | Order detail page — below the page header    |
| `customer.detail`   | Customer detail page — below the page header |
| `product.editor`    | Product editor — below the page header       |

The canonical list lives in `ADMIN_SLOT_NAMES` in `app/core/admin/slots/index.server.js`.

### Contributing a Block

Same as storefront: put the component under `blocks/`, then register it in `manifest.blocks` from `index.server.js`. Files are not auto-discovered. For example, slot `dashboard.widgets` → `blocks/dashboard/widgets.jsx`:

```
app/plugins/my-plugin/blocks/dashboard/widgets.jsx
```

```js
import DashboardWidgetsBlock from './blocks/dashboard/widgets';

export const pluginManifest = definePlugin({
  blocks: {
    'dashboard.widgets': DashboardWidgetsBlock,
  },
});
```

Admin pages (the dashboard, the customer detail, the order detail and the product editor) load blocks with `getAdminSlotBlockComponents(slotName, slotProps)` from `app/core/admin/slots/index.server.js` and render them with `AdminSlotBlocks` (`app/ui/admin/slot-blocks.jsx`), so a block's islands hydrate. A block that throws or renders nothing is left out and logged (`Plugin UI failed to render`).

### Slot props

Each admin page passes context to plugin blocks via `slotProps`:

| Admin page      | `slotProps`                                                                           |
| --------------- | ------------------------------------------------------------------------------------- |
| Dashboard       | `{ totalOrders, totalRevenueCents, abandonedCheckouts, lowStockCount, recentOrders }` |
| Order detail    | `{ order }`                                                                           |
| Customer detail | `{ customer }`                                                                        |
| Product editor  | `{ product, mode }` (`mode` is `'create'` or `'edit'`)                                |

Blocks only render when the plugin is enabled. Render order follows `pluginOrder ∩ enabledPlugins` (same as storefront slots and i18n catalog merge).

---

## Building a Plugin (example)

First-party plugins install under `app/plugins/<slug>/` (for example `meilisearch`, `resend`, `sendgrid`, `aws-ses`). Third-party plugins follow the same layout.

Minimal plugin:

```
app/plugins/my-plugin/
  package.json
  index.server.js
```

`package.json` identity:

```json
{
  "name": "@acme/my-plugin",
  "version": "0.1.0",
  "description": "Example plugin",
  "private": true,
  "bermooda": {
    "title": "My Plugin",
    "slug": "my-plugin",
    "engine": ">=0.1.0"
  }
}
```

`index.server.js` runtime:

```js
import { defineHooks, definePlugin } from '#/core/plugins/index.server';

export const pluginManifest = definePlugin({
  hooks: defineHooks({
    'order.created': async (payload) => {
      // Handle the event. Import core helpers directly — no ctx.
    },
  }),
});

export default pluginManifest;
```

Optional folders (`admin/`, `storefront/`, `blocks/`, `i18n/`) follow the layout below. Discovery merges `package.json` identity with the `definePlugin()` runtime export; the folder name must equal `bermooda.slug`.

Translation keys should be prefixed with a camelCase version of the plugin slug to avoid collisions.

---

## Plugin Folder Layout

```
app/plugins/
  <slug>/
    package.json             Identity — name/id, version, description, bermooda.title, bermooda.slug, bermooda.contract, settings.
    tsconfig.json            "jsxImportSource": "remix/component" (plugins with UI).
    index.server.js          Runtime entry. Calls definePlugin() and exports pluginManifest (including blocks).
    admin/
      routes/
        index.server.js      Route descriptors: Component, optional loader/action.
        index.test.server.js Colocated server route tests (optional).
      public/                Islands of the admin pages (optional).
    storefront/
      routes/
        index.server.js      Route descriptors: Component, optional loader/action.
        index.test.server.js Colocated server route tests (optional).
      public/                Islands (optional): the only plugin modules the browser loads.
    blocks/
      <area>/
        <leaf>.jsx           Convention only — import into index.server.js and list in manifest.blocks.
                             Example: blocks/product/after-description.jsx → 'product.afterDescription'
    i18n/
      en.json                Translation key/value pairs. Merged into the platform i18n catalog when enabled.
```

All files except `package.json` and `index.server.js` are optional. Only create the ones your plugin needs.

The `index.server.js` file is the runtime module imported at startup. It must export `pluginManifest` as a named export and as the default export. The plugin folder name must equal `bermooda.slug`; route modules are discovered from folders, not from `adminRoutes` or `storefrontRoutes` metadata. Slot blocks are **not** discovered from `blocks/` — only entries in `manifest.blocks` are used at runtime.

## i18n

Plugin catalogs under `i18n/<locale>.json` merge into storefront/admin message catalogs only for plugins in `pluginOrder ∩ enabledPlugins` (ordered intersection). Enabling/disabling a plugin or changing plugin order busts the `i18n:` cache prefix.

Put admin-only strings under `admin.` (for example `admin.plugins.meilisearch.reindex`). The storefront layout drops the `admin.*` namespace from the catalog it sends to shoppers, so storefront blocks and `/apps/<slug>` pages must use keys outside it. A catalog file that is not valid JSON, or is not a JSON object, is logged (`Skipping unreadable i18n catalog`) and skipped; the rest of the catalog still loads. See [docs/i18n.md](i18n.md).

## Single-process enable state

`isEnabled`, wired hooks, and providers live in the current Node process. Multi-instance deploys can diverge after a toggle until each process reloads plugins (restart) or you add shared invalidation. Persisted `enabledPlugins` is the source of truth across restarts; in-memory wiring is not shared.

### Multi-instance deploys

Enable/disable and theme activation update only the process that handled the admin request (live wiring / local cache bust). Other instances keep their in-memory plugin registry and `activeTheme` TTL caches until restart or expiry.

**Runbook:** after plugin enable/disable or a theme switch, restart **all** app processes so every instance matches persisted `enabledPlugins` / `activeTheme`. Or accept per-process divergence and TTL lag (theme resolution is cached ~5 minutes; plugin hook wiring does not catch up without a restart or shared invalidation). There is no built-in cross-instance invalidation today.

## Plugin npm dependencies

Plugins may declare their own packages in `package.json` `dependencies` / `optionalDependencies`. The bermooda CLI installs those into `app/plugins/<slug>/node_modules` on `plugin add`. Contributors install plugins with the CLI (`bermooda plugin add`); use `npm run extensions:install-deps` to refresh nested deps for extensions already on disk.

- Prefer `peerDependencies` for shared shop libraries (`remix`, etc.) so they resolve from the shop root.
- `npm run build` runs `prebuild` → `extensions:install-deps` so nested `node_modules` exist on every build.
- `extensions:install-deps` runs `npm ci` for extensions that ship a `package-lock.json` (reproducible, never rewrites the lockfile) and `npm install` otherwise. Ship a lockfile with published plugins. An extension `package.json` that is not valid JSON fails the install/build with its path.
- npm lifecycle scripts (`preinstall`, `install`, `postinstall`, `prepare`) of extension dependencies do **not** run: `extensions:install-deps` passes `--ignore-scripts`, because they would execute third-party code with full access to the build environment (env vars, registry tokens). Only the shop operator can opt in, with `BERMOODA_EXTENSION_INSTALL_SCRIPTS`: `1` / `true` / `all` for every extension, or a comma list of `<kind>/<slug>` (for example `plugins/resend,themes/default`). A plugin cannot opt itself in from its own `package.json`. For Docker, pass it as a build arg: `docker build --build-arg BERMOODA_EXTENSION_INSTALL_SCRIPTS=plugins/resend .`
- Plugins run from source at runtime and resolve their own packages from `app/plugins/<slug>/node_modules`, so those nested installs must exist wherever the shop runs. The Docker image keeps them.
- Native addons that cannot be bundled should be shop-root dependencies (or peers installed at the shop root), not extension-only nested installs.

---

## Contract 2 (`remix/component`)

Plugin UI (route `Component`s and `blocks`) is written in `remix/component`, Remix v3's component model, the same as themes: see [Contract 2 in the theme guide](themes.md#contract-2-remixcomponent) for components, props, the storefront SDK and islands. A plugin with UI:

- sets `"bermooda": { "contract": 2 }` in `package.json` and lists `remix` in `peerDependencies`;
- adds a `tsconfig.json` with `"jsxImportSource": "remix/component"` and `"allowJs": true`;
- puts islands in a `public/` folder (for example `storefront/public/`) and lists the npm packages they import in `bermooda.browserPackages`.

Server-only plugins change nothing.

---

## Porting a React plugin

1. In `package.json`, set `bermooda.contract` to `2`, raise `bermooda.engine` to `>=0.14.0`, replace the `react`/`react-router` peer dependencies with `remix`, and add `tsconfig.json` (above).
2. Rewrite each block and route component as `(handle) => () => jsx`, reading props from `handle.props` in the render function. Replace `<Link>` with `<a href>`, `<Form>` with `<form>`, and `useActionData()` with the `actionData` prop.
3. Move each route's `Component` into its descriptor in `admin/routes/index.server.js` or `storefront/routes/index.server.js`, and delete `routes.client.js` (or keep it: it is still merged by path).
4. Move browser behavior into islands in a `public/` folder.
5. Check the plugin's pages and slots on a dev shop (`npm run dev:server`).
