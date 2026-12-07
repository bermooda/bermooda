# Theme System

This document covers the bermooda theme system for developers building or customizing storefront themes.

---

## Overview

Themes control the visual presentation of the storefront. Each theme is a folder under `app/themes/<slug>/` with `package.json`, a client-safe `index.js`, `components/`, and optional `i18n/` translations. The folder name matches `package.json` `bermooda.slug`.

The registered theme `id` is always the full package name from `package.json` `name` (for example `@bermooda/theme-default`). The filesystem path and i18n path use `bermooda.slug` (for example `app/themes/default/`).

The theme engine has three responsibilities:

1. **Runtime validation** — `defineTheme({ components })` validates the component map in a client-safe entry module.
2. **Discovery and registration** — theme bootstrap merges `package.json` identity with the `index.js` runtime export and registers the result in an in-memory registry keyed by full package id.
3. **Resolution** — `resolveActiveTheme` reads the `activeTheme` setting from the database (TTL-cached for 5 minutes) and returns the matching manifest from the registry. The setting stores the full package id.

Theme registry code lives in `app/core/themes/index.server.js`. The module is server-only; never import it in client bundles.

---

## Discovery

At startup the server lists the `app/themes/<slug>/` folders that have an `index.js` and reads their `package.json` (runtime discovery with `fs` and `import()`, `#/core/extensions/discovery.server`; no build step). It checks `bermooda.engine` before it imports anything, so an incompatible theme is logged and skipped without loading its code; then it imports `index.js` and registers the theme. Discovery finishes before `whenReady()` resolves; a duplicate slug or a folder without `package.json` stops the server. `registerTheme` also fills the client-safe component registry (`#/core/themes/storefront-components`), so SSR resolves components synchronously.

In the browser, the component registry lazy-globs the same files with Vite's `import.meta.glob` (until the storefront moves to Remix in Phase 4): each theme's `index.js` is its own chunk, and only the active theme's chunk is downloaded. The first `getStorefrontComponent` call for a theme that hasn't loaded yet suspends (React `use`) until its chunk arrives. On first load that happens during hydration, and React keeps the server HTML until then. On a client-side navigation to a newly activated theme, React Router keeps the previous page until then. Installed but inactive themes add nothing to what shoppers download. The active theme's chunk is fetched after the route modules start, so it adds one request to the critical path.

Shared pure helpers live in `app/core/themes/discover-shared.js`:

- `buildMergedThemeManifest(pkg, runtime)` — wraps `mergeExtensionPackage`
- `indexThemeManifest(registry, manifest)` — indexes by package `id` and `slug`

Failure modes for **malformed** packages (bad `package.json` identity, merge errors, invalid manifests):

| Surface                          | Behavior                                                              |
| -------------------------------- | --------------------------------------------------------------------- |
| Server (`discoverThemes`)        | Log via `#/utils/logger.server` and skip (`Skipping malformed theme`) |
| Client (`storefront-components`) | Silent skip (no logger in the browser)                                |

Incompatible `bermooda.engine` ranges are soft-skipped on the server with a log (`Skipping incompatible theme`). Folder/slug mismatches (`assertSlugMatchesFolder`) are also soft-skipped as malformed packages. Missing `package.json` for a theme folder and duplicate slugs still throw on the server.

Every soft-skipped theme is listed by `listSkippedThemes()` (`app/core/themes/index.server.js`) with its folder, package identity, `reason` (`incompatible` or `malformed`) and message. Admin → Themes shows them in a notice, so merchants see why a theme they installed is missing.

---

## Theme package contract

Every theme has a `package.json` for identity and display metadata:

```json
{
  "name": "@bermooda/theme-default",
  "version": "1.0.0",
  "description": "The default bermooda storefront theme.",
  "type": "module",
  "private": true,
  "bermooda": {
    "title": "Default",
    "slug": "default",
    "engine": ">=1.0.0",
    "settings": [
      { "key": "accentColor", "label": "Accent Color", "type": "text" }
    ]
  }
}
```

### Field reference

| Runtime field | Source              | Required | Description                                                                  |
| ------------- | ------------------- | -------- | ---------------------------------------------------------------------------- |
| `id`          | `name`              | yes      | Full package name, including scope. This is the registry and activeTheme id. |
| `version`     | `version`           | yes      | Theme version. Semver recommended.                                           |
| `description` | `description`       | no       | Short description shown in admin.                                            |
| `title`       | `bermooda.title`    | yes      | Human-readable display title shown in admin.                                 |
| `slug`        | `bermooda.slug`     | yes      | Lowercase hyphenated folder and i18n key.                                    |
| `engine`      | `bermooda.engine`   | yes      | Semver range of compatible bermooda app versions (e.g. `>=1.0.0`).           |
| `contract`    | `bermooda.contract` | no       | Component contract: `1` (React, the default) or `2` (`remix/component`).     |
| `settings`    | `bermooda.settings` | no       | Package-driven admin settings schema.                                        |
| `components`  | `index.js` runtime  | yes      | Map of component names to React components.                                  |

Rules:

- `id` is the full `package.json` `name`, such as `@bermooda/theme-default`.
- `"type": "module"` is required. The shop's server runs theme source with Node, which treats `.js` files in any other package as CommonJS; a theme without it stops the server at startup with an error that names its `package.json`.
- `bermooda.slug` must match `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Bundled folders use `app/themes/<slug>/`; the folder name must equal `bermooda.slug`.
- `activeTheme` stores the full package id.
- `bermooda.engine` is checked against the shop root `package.json` `version`. The bermooda CLI rejects install/update when incompatible; at runtime, discovery logs and soft-skips incompatible themes instead of failing startup. Admin → Themes lists the themes it skipped, and why.
- `bermooda.contract` says how the theme's components are written: `1` for React (what a theme without the field is), `2` for `remix/component`. Any other value makes the package malformed. Semver `engine` ranges cannot tell the two apart while bermooda is below 1.0, so the storefront's move to Remix (Phase 4 of the [Remix v3 migration](upgrading/remix-v3.md)) skips contract-1 themes by this field. Until then the field is read but nothing depends on it, and the storefront renders React themes.
- Filesystem and i18n resolution use slug, such as `app/themes/default/i18n/en.json`.

### Runtime entry

Theme components are registered from `index.js` with `defineTheme({ components })`. Do not pass identity fields to `defineTheme()`.

```js
import { defineTheme } from '#/core/themes/define';

import CartPage from './components/cart-page';
import CategoryPage from './components/category-page';
import CheckoutLayout from './components/checkout-layout';
import HomePage from './components/home-page';
import Layout from './components/layout';
import NotFoundPage from './components/not-found-page';
import ProductPage from './components/product-page';

export default defineTheme({
  components: {
    Layout,
    HomePage,
    ProductPage,
    CategoryPage,
    CartPage,
    CheckoutLayout,
    NotFoundPage,
  },
});
```

### Imports

Inside a theme package (`app/themes/<slug>/`):

- Import **sibling theme modules** with **relative** paths (for example `./components/home-page`, `../storefront-chrome`).
- Import **core app modules** with the `#/…` alias (for example `#/core/themes/define`, `#/core`, `#/components/slot-blocks`).
- Outside themes, the core app and routes continue to load themes via `#/themes/<slug>/…`.

Oxlint enforces the sibling-import rule with `no-restricted-imports` on `app/themes/**`.

### Folder layout

```
app/themes/
  <slug>/
    package.json        Identity — name/id, version, description, bermooda.title, bermooda.slug, settings.
    index.js            Runtime entry. Calls defineTheme({ components }).
    components/
      layout.jsx
      home-page.jsx
      product-page.jsx
      category-page.jsx
      cart-page.jsx
      checkout-layout.jsx
      not-found-page.jsx
    i18n/
      en.json           Translation key/value pairs for this theme slug.
```

### Engine-required components

Every theme must supply these components in its `components` map. `defineTheme` throws if any are absent (`REQUIRED_COMPONENTS` in `app/core/themes/manifest.js`).

| Component name   | Where it renders                                              |
| ---------------- | ------------------------------------------------------------- |
| `Layout`         | Theme chrome (nav, footer, etc.) — see Layout ownership below |
| `HomePage`       | `/` — the storefront home page                                |
| `ProductPage`    | `/products/:slug` — single product detail page                |
| `CategoryPage`   | `/categories/:slug` — product listing for a category          |
| `CartPage`       | `/cart` — shopping cart                                       |
| `CheckoutLayout` | `/checkout` — multi-step checkout shell (used as the page)    |
| `NotFoundPage`   | Catch-all 404 (`routes/404.jsx`)                              |

### Route-required components

Storefront routes resolve these via `getStorefrontComponent` and **throw** if missing. Ship them in a complete theme even though `defineTheme` does not enforce them.

| Component name           | Where it renders / purpose                             |
| ------------------------ | ------------------------------------------------------ |
| `PagePage`               | `/pages/:slug` (and CMS page paths)                    |
| `CollectionPage`         | `/collections/:handle`                                 |
| `SearchPage`             | `/search`                                              |
| `CheckoutThankYouPage`   | `/thank-you/:orderNumber` — post-purchase confirmation |
| `AccountLayout`          | Shell for authenticated `/account/*` (account layout)  |
| `AccountDashboard`       | `/account` — customer overview                         |
| `AccountOrdersPage`      | `/account/orders` — order history                      |
| `AccountOrderDetailPage` | `/account/orders/:id` — single order detail            |
| `AccountAddressesPage`   | `/account/addresses` — saved address management        |
| `AccountProfilePage`     | `/account/profile` — profile editing                   |
| `AccountWishlistPage`    | `/account/wishlist`                                    |
| `AccountLoyaltyPage`     | `/account/loyalty`                                     |
| `LoginPage`              | `/account/login`                                       |
| `RegisterPage`           | `/account/register`                                    |
| `ForgotPasswordPage`     | `/account/forgot-password`                             |
| `ResetPasswordPage`      | `/account/reset-password`                              |

### Optional components

Theme-internal helpers used by other theme components. Routes do not throw if these are absent.

| Component name     | Purpose                                      |
| ------------------ | -------------------------------------------- |
| `ProductCard`      | Reusable card used inside product grids      |
| `ProductGrid`      | Grid layout for lists of `ProductCard` items |
| `LocaleSwitcher`   | UI control for changing the active locale    |
| `CurrencySwitcher` | UI control for changing the active currency  |

### Layout ownership

Storefront `_layout.jsx` does **not** render the theme `Layout`. It provides i18n context, menus, locale/currency, and layout slot blocks to child routes via the loader.

Theme page components **self-wrap** with `Layout` (nav/footer chrome). Route modules must **not** wrap `Layout` around theme pages — including `routes/404.jsx`, which renders only `NotFoundPage` (the page owns chrome). Themes must wrap `NotFoundPage` the same way as other pages (e.g. `StorefrontShell` in `@bermooda/theme-default`). Companion agent prompt for that theme change: `docs/superpowers/prompts/2026-08-04-theme-default-notfound-self-wrap.md`.

The sole route-owned Layout exception is the plugin apps host (`storefront/apps/$pluginId.jsx` / `/apps/:pluginId/*`). Plugin storefront pages are not theme pages and cannot import theme `Layout` without coupling, so that dispatcher resolves `Layout` once and wraps plugin content (and status messages).

Account routes use optional-but-route-required `AccountLayout` from `account/_layout.jsx`. The checkout page **is** `CheckoutLayout` (not a nested layout wrapper around other theme pages).

### Theme settings

The optional `bermooda.settings` array lets themes declare admin-configurable options. Each entry has:

| Key       | Type                             | Description                                                                                         |
| --------- | -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `key`     | `string`                         | Storage key (prefixed `theme.<id>.<key>` in the settings table, where id is the full package name). |
| `label`   | `string`                         | Label shown in the admin form                                                                       |
| `type`    | `'text' \| 'select' \| 'toggle'` | Input type rendered in the admin UI                                                                 |
| `options` | `string[] \| {value,label}[]`    | Choices for `select` type                                                                           |
| `default` | `any`                            | Fallback value when nothing is saved                                                                |

Admin loads and saves values with `loadThemeSettings` / `saveThemeSettings` (and the Admin API equivalent). Storefront loaders receive the same values as `themeSettings` from `loadStorefrontPageContext(request)`. Pass `themeSettings` as props into theme page components when they need settings (the home loader does this today; other routes should adopt the same pattern as needed).

---

## Page context

Prefer `loadStorefrontPageContext(request)` from `#/core/storefront/page-context.server`. It returns `{ themeId, locale, currency, themeSettings }` by resolving the active theme (`preloadStorefrontTheme`), request locale, and request currency in parallel, then loading persisted settings for the active theme manifest (`loadThemeSettings`). When the theme has no settings schema (or is unregistered), `themeSettings` is `{}`.

Pass `themeId` into `getStorefrontComponent(name, themeId)`. Pass `themeSettings` (and other loader fields) as props to the theme page component. Do not resolve the active theme again in the route component.

```js
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  const { themeId, locale, currency, themeSettings } =
    await loadStorefrontPageContext(request);
  return { themeId, locale, currency, themeSettings /* … */ };
}

export default function SomeRoute() {
  const { themeId, ...data } = useLoaderData();
  const HomePage = getStorefrontComponent('HomePage', themeId);
  if (!HomePage) throw new Error('HomePage theme component not found');
  return <HomePage {...data} />;
}
```

---

## Prices and currency

**Money model.** Every amount (`priceCents`, `totalCents`, `balanceCents`, …) is an integer in _cents_: 1/100 of the currency's major unit, for **every** currency. `1999` USD is $19.99, and ¥1,000 is stored as `100000`. Zero-decimal currencies only hold whole units, so stored JPY cents are always a multiple of 100. Admin inputs and the gift-card and discount validators enforce this. Payment providers convert to ISO 4217 minor units themselves (`centsToMinorUnits` / `centsToMajorUnitString` in `#/core/currency/format`). Themes never convert.

**Formatting.** Use `formatPrice(cents, currency, locale)` from `#/core` (client-safe). It formats at the currency's own precision (`$19.99`, `¥1,000`, `KWD 12.340`) and falls back to a plain decimal instead of throwing on a bad currency or locale. Inside the storefront layout, `useFormatPrice()` from `#/hooks/use-format-price` binds the active locale for you.

**Which currency.** `currency` from `loadStorefrontPageContext` is the first match in this order, using each only when it's in the shop's enabled currencies:

1. the shopper's `currency` cookie, set by `POST /api/set-currency` (the `CurrencySwitcher`)
2. the request's sales channel currency, for non-default channels (domain-mapped channels)
3. the `defaultCurrency` setting

The default channel always defers to `defaultCurrency`. Use the request `currency` to pick catalog prices (`pickVariantPriceForCurrency`). Format cart and order amounts with the record's own currency (`cart.currency`, `order.currency`): the cart and checkout routes already pass the cart's currency as `currency`. Switching currency reprices the shopper's cart; when an item has no price in the new currency, the cart keeps its currency and add-to-cart returns an explanatory `error`.

---

## Slot Names

Slots are named injection points in the storefront layout where plugins can contribute UI blocks. The full list of well-known slot names is exported as `SLOT_NAMES` from `app/core/themes/index.server.js`.

| Slot name                  | Location in the storefront                                 |
| -------------------------- | ---------------------------------------------------------- |
| `home.hero`                | Hero area at the top of the home page, above main content  |
| `home.featured`            | Featured section on the home page, below the hero          |
| `product.afterDescription` | Below the product description on the product detail page   |
| `product.sidebar`          | Sidebar column on the product detail page                  |
| `category.top`             | Above the product grid on category listing pages           |
| `cart.summary`             | Inside the cart summary panel                              |
| `checkout.afterPayment`    | Below the payment fields in the checkout flow              |
| `account.dashboard`        | Inside the customer account dashboard                      |
| `layout.header`            | Inside the global site header (rendered by theme `Layout`) |
| `layout.footer`            | Inside the global site footer (rendered by theme `Layout`) |

The default theme renders all 10 of these slots. Route loaders fetch blocks server-side and pass a `slotBlocks` map into the theme component or shell that owns the slot. Storefront `_layout.jsx` loads `layout.header` / `layout.footer` for theme chrome; page-owned slots are loaded in the corresponding page loaders.

Themes render slots by calling `getSlotBlocks(slotName)` or `getSlotBlocksMap(slotNames)` and mounting each returned `{ pluginId, component }` entry. The shared `SlotBlocks` component in `app/components/slot-blocks/index.jsx` accepts optional `slotProps`, which are spread into every plugin block so blocks can receive page-specific data like `product`, `cart`, `category`, or checkout state.

Example:

```jsx
import SlotBlocks from '#/components/slot-blocks';

<SlotBlocks
  blocks={slotBlocks['product.afterDescription']}
  slotProps={{ product, locale, currency }}
/>;
```

---

## API Reference

Server functions are exported from `app/core/themes/index.server.js`. Client-safe helpers: `defineTheme` from `#/core/themes/define`, and `getStorefrontComponent` from `#/core/themes/storefront-components`.

---

### `defineTheme(runtime)`

Validates theme runtime configuration. Throws a `TypeError` if runtime is not a non-null object. Throws an `Error` if `components` is missing or if any required component is absent from `runtime.components`.

Returns the runtime object unchanged on success. Use this from theme `index.js`; identity comes from sibling `package.json`.

```js
import { defineTheme } from '#/core/themes/define';

export default defineTheme({
  components: {
    Layout,
    HomePage,
    ProductPage,
    CategoryPage,
    CartPage,
    CheckoutLayout,
    NotFoundPage,
  },
});
```

---

### `registerTheme(manifest)`

Validates a fully merged manifest, then stores it in the in-memory registry under `manifest.id`. Logs `Theme registered` at info level. Returns the validated manifest.

Call this at application startup for every bundled theme after merging `package.json` identity with the `index.js` runtime export. Calling `registerTheme` with an `id` that is already registered overwrites the previous entry.

```js
import { mergeExtensionPackage } from '#/core/extensions/package-meta';
import { registerTheme } from '#/core/themes/index.server';
import runtime from '#/themes/aurora/index';
import pkg from '#/themes/aurora/package.json';

registerTheme(mergeExtensionPackage(pkg, runtime));
```

---

### `listSkippedThemes()`

Returns the installed themes the last discovery skipped, in folder order: `{ folder, id, title, version, reason, message }`, where `reason` is `'incompatible'` (its `bermooda.engine` does not match this shop) or `'malformed'` (a bad `package.json` or runtime export). `id`, `title` and `version` are `null` when the package does not have them. Admin → Themes renders them as a notice.

```js
import { listSkippedThemes } from '#/core/themes/index.server';

for (const { folder, reason, message } of listSkippedThemes()) {
  // e.g. 'aurora', 'incompatible', 'theme "aurora" requires bermooda >=0.20.0 (shop is 0.14.0)'
}
```

---

### `resolveActiveTheme()`

Async. Reads `Setting.activeTheme` from the database (cached for 5 minutes under the key `theme:active`). Returns the manifest from the in-memory registry whose full package id matches the stored value, or `null` if the setting is unset or the id is not registered.

```js
import { resolveActiveTheme } from '#/core/themes/index.server';

const theme = await resolveActiveTheme();
if (!theme) {
  // no active theme configured or theme not registered
}
```

**Cache invalidation:** `setActiveTheme(themeId)` writes `Setting.activeTheme`, deletes `theme:active`, clears the in-process preload cache, and busts the `i18n:` cache prefix (message catalogs embed the active theme slug). The admin themes UI uses this path so the current process picks up the change on the next request.

---

### `preloadStorefrontTheme()`

Async. Resolves the active theme id (via `resolveActiveTheme`) and caches it in-process for 60 seconds. Returns the theme package id, or `@bermooda/theme-default` when unset. Used by `loadStorefrontPageContext`.

---

### `getStorefrontComponent(name, themeId)`

**Sync once the theme is loaded.** Client-safe. Resolves a single component by name from a registered theme. Import from `#/core/themes/storefront-components` (not from the server registry). Call it during render: in the browser, the first lookup for a theme whose chunk hasn't loaded suspends until it has (see [Discovery](#discovery)).

- Callers **must** pass `themeId` from loader data (`loadStorefrontPageContext` or `preloadStorefrontTheme`).
- Returns `null` if `themeId` is missing/unknown or the component is not in `manifest.components`.
- There is **no** silent fallback to “first registered theme”.

```js
import { getStorefrontComponent } from '#/core/themes/storefront-components';

const Layout = getStorefrontComponent('Layout', themeId);
```

---

### `getSlotBlocks(slotName)`

Async. Returns an ordered array of `{ pluginId: string, component: unknown }` objects for the given slot, ordered by `Setting.pluginOrder`. The plugin order setting is TTL-cached (5 minutes, key `setting:pluginOrder`).

```js
import { getSlotBlocks } from '#/core/themes/index.server';

const blocks = await getSlotBlocks('home.hero');
for (const { pluginId, component: Block } of blocks) {
  // render <Block key={pluginId} />
}
```

---

### `getSlotBlocksMap(slotNames)`

Async. Returns an object keyed by slot name where each value is the ordered block array for that slot. Use this when a loader needs to hydrate multiple slots in one pass and pass a consistent `slotBlocks` map to the theme.

```js
import { getSlotBlocksMap } from '#/core/themes/index.server';

const slotBlocks = await getSlotBlocksMap(['layout.header', 'layout.footer']);
```

---

### `SLOT_NAMES`

Array of the 10 well-known slot name strings. Import this when you need to validate a slot name or enumerate all slots.

```js
import { SLOT_NAMES } from '#/core/themes/index.server';
```

---

## Creating a Custom Theme by Forking the Default

The simplest way to build a new theme is to copy the default theme folder and modify it incrementally.

### Step 1 — Copy the default theme folder

```
cp -r app/themes/default app/themes/aurora
```

### Step 2 — Update package metadata

Open `app/themes/aurora/package.json`. Change `name`, `description`, `bermooda.title`, and `bermooda.slug` to match your theme. The registered id is the full package `name`, and the folder must match `bermooda.slug`.

```json
{
  "name": "@bermooda/theme-aurora",
  "version": "1.0.0",
  "description": "A custom theme forked from the default.",
  "private": true,
  "bermooda": {
    "title": "Aurora",
    "slug": "aurora",
    "engine": ">=1.0.0"
  }
}
```

### Step 3 — Update the runtime entry

Open `app/themes/aurora/index.js`. Keep the component imports you want and export `defineTheme({ components })` without identity fields:

```js
import { defineTheme } from '#/core/themes/define';

import CartPage from './components/cart-page';
import CategoryPage from './components/category-page';
import CheckoutLayout from './components/checkout-layout';
import HomePage from './components/home-page';
import Layout from './components/layout';
import NotFoundPage from './components/not-found-page';
import ProductPage from './components/product-page';

export default defineTheme({
  components: {
    Layout,
    HomePage,
    ProductPage,
    CategoryPage,
    CartPage,
    CheckoutLayout,
    NotFoundPage,
  },
});
```

### Step 4 — Implement required components

At minimum you must implement all seven engine-required components. A complete storefront also needs the route-required pages listed above (CMS pages, search, collections, account, thank-you). The copied files from the default theme are already valid implementations — start by editing them rather than writing from scratch.

The engine-required components are located at:

```
app/themes/aurora/components/layout.jsx
app/themes/aurora/components/home-page.jsx
app/themes/aurora/components/product-page.jsx
app/themes/aurora/components/category-page.jsx
app/themes/aurora/components/cart-page.jsx
app/themes/aurora/components/checkout-layout.jsx
app/themes/aurora/components/not-found-page.jsx
```

Optional theme-internal helpers you do not intend to customize can be left as copied from the default, or removed from the `components` map if they are not needed.

### Step 5 — Update i18n translations (optional)

If you want to ship custom translation strings, edit `app/themes/aurora/i18n/en.json`. The theme i18n keys follow the same format used by the default theme. Add additional locale files as needed (e.g. `de.json`, `fr.json`).

### Step 6 — Register the theme at startup

Import the package metadata and runtime entry, merge them, and call `registerTheme` early in your server initialization. The right place is wherever you register other startup-time resources.

```js
import { mergeExtensionPackage } from '#/core/extensions/package-meta';
import { registerTheme } from '#/core/themes/index.server';
import auroraRuntime from '#/themes/aurora/index';
import auroraPkg from '#/themes/aurora/package.json';

registerTheme(mergeExtensionPackage(auroraPkg, auroraRuntime));
```

Both the `default` and `aurora` themes can be registered simultaneously. The active theme is determined by the database setting, not by registration order.

### Step 7 — Activate the theme

See the next section for how to activate your theme via the admin UI or the database seed.

---

## Switching the Active Theme

### Via the admin UI

Navigate to `/admin/themes`. Every registered theme is displayed as a card. Click **Activate** on the theme you want to make active. The action calls `setActiveTheme`, which writes the full package theme `id` to `Setting.activeTheme`, invalidates the in-memory theme caches, and busts the `i18n:` cache prefix so the storefront picks up the new theme (and catalogs) on the next request in that process.

If the admin UI shows a warning that "the active theme ID is set to X but no matching theme is registered", the theme has not been registered at startup. Register it (Step 6 above) and restart the server.

### Via the database seed

For local development or CI environments, set the active theme directly in `prisma/seed.js`:

```js
await upsertSetting('activeTheme', '@bermooda/theme-aurora');
```

Then re-run the seed:

```
npx prisma db seed
```

The TTL / preload caches will expire within their windows, or restart the dev server to pick up the change immediately.

---

## Notes and Constraints

- **Relative sibling imports.** Theme files must not import each other via `#/themes/…`; use relative paths. Keep `#/…` for core app modules.
- **Client-safe runtime entry.** Theme `index.js` imports `defineTheme` from `#/core/themes/define`, not from the server-only registry. Component lookup uses `#/core/themes/storefront-components`.
- **Server-only registry.** `app/core/themes/index.server.js` must never be imported in client code. The `.server.js` suffix enforces this in React Router / Vite builds.
- **Own npm dependencies.** Themes may list packages in `package.json` `dependencies`. Install them into the theme folder (`npm install` in that directory — the CLI and `npm run extensions:install` / `extensions:install-deps` do this). Prefer `peerDependencies` for shared shop libraries (`react`, `react-dom`, `react-router`). Themes run from source at runtime and resolve their own packages from `app/themes/<slug>/node_modules`, so those nested installs must exist wherever the shop runs (the Docker image keeps them). `extensions:install-deps` uses `npm ci` when the theme ships a `package-lock.json` and skips dependency lifecycle scripts (`--ignore-scripts`) unless the shop operator sets `BERMOODA_EXTENSION_INSTALL_SCRIPTS` (`1` / `true` / `all`, or a comma list such as `themes/default`; Docker: `--build-arg`). A theme cannot opt itself in. See [Plugin npm dependencies](plugins.md#plugin-npm-dependencies).
- **In-memory registry.** The registry is process-local. In a multi-process deployment (e.g. multiple Node workers) every process registers themes independently at startup from the same source files, so the registry is consistent across processes without any shared state.
- **Single-process activeTheme caches.** `resolveActiveTheme` / `preloadStorefrontTheme` use in-process TTL caches. Multi-instance deploys may lag until each process’s TTL expires (or restart), even though the activating process busts its own cache immediately.
- **i18n catalogs.** `loadMessages` merges core + active theme slug + plugins in `pluginOrder ∩ enabledPlugins`. `setActiveTheme` and plugin enable/order changes bust the `i18n:` cache prefix. The storefront layout sends `loadStorefrontMessages(locale)`, which is the same catalog minus the `admin.*` namespace (flat `admin.x` keys or a nested `admin` object), so theme strings must not use `admin.` keys. Locale resolution and the `<html lang>` attribute follow the storefront layout's resolved `locale`; see [docs/i18n.md](i18n.md).
- **No npm-package themes in v1.** Themes must live under `app/themes/<slug>/` as local folders with package-style metadata. External theme packages installed via npm are not supported in the current version.
- **Testing.** The `__resetRegistry()` export is provided exclusively for test teardown. Do not call it in production code.
