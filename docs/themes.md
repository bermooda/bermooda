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

At startup the server lists the `app/themes/<slug>/` folders that have an `index.js` and reads their `package.json` (runtime discovery with `fs` and `import()`, `#/core/extensions/discovery.server`; no build step). It checks `bermooda.engine` before it imports anything, so an incompatible theme is logged and skipped without loading its code; then it imports `index.js` and registers the theme. Discovery finishes before `whenReady()` resolves; a duplicate slug or a folder without `package.json` stops the server. `registerTheme` also fills the component registry (`#/core/themes/storefront-components`), which storefront pages read synchronously when they render.

Themes render on the server only. Nothing of a theme reaches the browser except its islands (see [Contract 2](#contract-2-remixcomponent)): the modules under `components/public/` that a page actually renders, which the asset server serves at `/_assets/…`. Installed but inactive themes add nothing to what shoppers download.

Shared pure helpers live in `app/core/themes/discover-shared.js`:

- `buildMergedThemeManifest(pkg, runtime)` — wraps `mergeExtensionPackage`
- `indexThemeManifest(registry, manifest)` — indexes by package `id` and `slug`

Failure modes for **malformed** packages (bad `package.json` identity, merge errors, invalid manifests):

| Surface                   | Behavior                                                              |
| ------------------------- | --------------------------------------------------------------------- |
| Server (`discoverThemes`) | Log via `#/utils/logger.server` and skip (`Skipping malformed theme`) |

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

| Runtime field     | Source                     | Required | Description                                                                        |
| ----------------- | -------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `id`              | `name`                     | yes      | Full package name, including scope. This is the registry and activeTheme id.       |
| `version`         | `version`                  | yes      | Theme version. Semver recommended.                                                 |
| `description`     | `description`              | no       | Short description shown in admin.                                                  |
| `title`           | `bermooda.title`           | yes      | Human-readable display title shown in admin.                                       |
| `slug`            | `bermooda.slug`            | yes      | Lowercase hyphenated folder and i18n key.                                          |
| `engine`          | `bermooda.engine`          | yes      | Semver range of compatible bermooda app versions (e.g. `>=1.0.0`).                 |
| `contract`        | `bermooda.contract`        | yes      | Component contract: `2` (`remix/component`). `1` (React) is skipped.               |
| `settings`        | `bermooda.settings`        | no       | Package-driven admin settings schema.                                              |
| `browserPackages` | `bermooda.browserPackages` | no       | npm packages the theme's islands import in the browser (e.g. `@stripe/stripe-js`). |
| `components`      | `index.js` runtime         | yes      | Map of component names to `remix/component` components.                            |

Rules:

- `id` is the full `package.json` `name`, such as `@bermooda/theme-default`.
- `"type": "module"` is required. The shop's server runs theme source with Node, which treats `.js` files in any other package as CommonJS; a theme without it stops the server at startup with an error that names its `package.json`.
- `bermooda.slug` must match `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Bundled folders use `app/themes/<slug>/`; the folder name must equal `bermooda.slug`.
- `activeTheme` stores the full package id.
- `bermooda.engine` is checked against the shop root `package.json` `version`. The bermooda CLI rejects install/update when incompatible; at runtime, discovery logs and soft-skips incompatible themes instead of failing startup. Admin → Themes lists the themes it skipped, and why.
- `bermooda.contract` says how the theme's components are written: `1` for React (what a theme without the field is), `2` for `remix/component`. Any other value makes the package malformed. The storefront renders contract-2 themes only: discovery skips a contract-1 theme without importing it, and Admin → Themes lists it with the reason. Semver `engine` ranges cannot tell the two apart while bermooda is below 1.0, which is why the field exists. See [Porting a React theme](#porting-a-react-theme).
- `bermooda.browserPackages` lists the npm packages (installed in the theme's `node_modules`) that its islands import in the browser. The asset server serves only the shop's own browser packages and these; an island that imports anything else fails to load.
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
- Import **core app modules** with the `#/…` alias. Theme components import the storefront SDK, `#/core/storefront/sdk` (see [Contract 2](#contract-2-remixcomponent)), and `#/core/themes/define` in `index.js`. Shared UI from `#/ui/…` (such as the icons in `#/ui/public/icons/…`) is fine too. Never import `*.server` modules.
- Outside themes, the core app and routes continue to load themes via `#/themes/<slug>/…`.

Oxlint enforces the sibling-import rule with `no-restricted-imports` on `app/themes/**`.

### Folder layout

```
app/themes/
  <slug>/
    package.json        Identity — name/id, version, description, bermooda.title, bermooda.slug, bermooda.contract, settings.
    tsconfig.json       "jsxImportSource": "remix/component" for the theme's JSX.
    index.js            Runtime entry. Calls defineTheme({ components }).
    components/
      public/           Islands: the only theme modules the browser loads.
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
| `NotFoundPage`   | Any URL nothing else answers, and pages that return 404       |

### Route-required components

Storefront pages resolve these via `getStorefrontComponent` and answer `503 Storefront unavailable` if one is missing. Ship them in a complete theme even though `defineTheme` does not enforce them.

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

The order confirmation page opens only for the browser that placed the order (a cookie), a link with the order's key, and the signed-in customer it belongs to; anyone else gets the 404 page. When an inline payment form finishes, send the shopper to `actionData.paymentElement.thankYouPath`, which has the key, rather than building `/thank-you/<orderNumber>`: a bank may return them in another browser.

### Optional components

Theme-internal helpers used by other theme components. Routes do not throw if these are absent.

| Component name     | Purpose                                      |
| ------------------ | -------------------------------------------- |
| `ProductCard`      | Reusable card used inside product grids      |
| `ProductGrid`      | Grid layout for lists of `ProductCard` items |
| `LocaleSwitcher`   | UI control for changing the active locale    |
| `CurrencySwitcher` | UI control for changing the active currency  |

### Layout ownership

The storefront middleware (`app/routes/storefront/_layout.js`) does **not** render the theme `Layout`. It loads i18n, menus, locale/currency and the layout slot blocks into the request; components read them with `getStorefront(handle)`.

Theme page components **self-wrap** with `Layout` (nav/footer chrome), `NotFoundPage` included (e.g. `StorefrontShell` in `@bermooda/theme-default`). Storefront pages must **not** wrap `Layout` around theme pages.

The sole page-owned Layout exception is the plugin apps host (`app/routes/storefront/apps/$pluginId.js`, `/apps/:pluginId/*`). Plugin storefront pages are not theme pages and cannot import theme `Layout` without coupling, so that dispatcher resolves `Layout` once and wraps plugin content (and status messages).

The account area wraps each page in the theme's `AccountLayout`, which receives `customer`. The checkout page **is** `CheckoutLayout` (not a nested layout wrapper around other theme pages).

### Theme settings

The optional `bermooda.settings` array lets themes declare admin-configurable options. Each entry has:

| Key       | Type                             | Description                                                                                         |
| --------- | -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `key`     | `string`                         | Storage key (prefixed `theme.<id>.<key>` in the settings table, where id is the full package name). |
| `label`   | `string`                         | Label shown in the admin form                                                                       |
| `type`    | `'text' \| 'select' \| 'toggle'` | Input type rendered in the admin UI                                                                 |
| `options` | `string[] \| {value,label}[]`    | Choices for `select` type                                                                           |
| `default` | `any`                            | Fallback value when nothing is saved                                                                |

Admin loads and saves values with `loadThemeSettings` / `saveThemeSettings` (and the Admin API equivalent). Storefront page functions receive the same values as `themeSettings` from `loadStorefrontPageContext(request)` and pass them to theme page components as props (the home page does this today; other pages should adopt the same pattern as needed).

---

## Contract 2 (`remix/component`)

A contract-2 theme is written in `remix/component`, Remix v3's component model. It is not React: a component is a function of a `handle` that returns a render function, and it renders on the server. Only islands run in the browser.

```jsx
import { getFormatPrice, getStorefront, getT } from '#/core/storefront/sdk';

import StorefrontShell from './storefront-chrome';

/** @param {import('remix/component').Handle<{ product: object }>} handle */
export default function ProductPage(handle) {
  return () => {
    const { product } = handle.props;
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { currency } = getStorefront(handle);
    return (
      <StorefrontShell>
        <h1>{product.title}</h1>
        <p>{formatPrice(product.priceCents, currency)}</p>
        <a href="/cart">{t('cart.title')}</a>
      </StorefrontShell>
    );
  };
}
```

**Props.** A page component gets what its page function returns (see [Page context](#page-context)), minus `themeId`. After a form post it also gets `actionData`, the action's result: errors to show, or the values to put back in the form. Pages in the account area and `AccountLayout` get `customer`, the signed-in customer.

**The SDK.** `#/core/storefront/sdk` is the theme's one import from the shop:

| Export                                                                                                                                                                                         | Purpose                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getStorefront(handle)`                                                                                                                                                                        | Request data: `locale`, `currency`, `channel`, `availableLocales`, `availableCurrencies`, `menus`, `slotBlocks`, `customer`, `pathname`, `search` |
| `getT(handle)`, `getLocale(handle)`, `getFormatPrice(handle)`, `getColorMode(handle)`                                                                                                          | Translations, locale, price formatting, the color mode                                                                                            |
| `getNonce(handle)`                                                                                                                                                                             | The request's Content Security Policy nonce: put it on every inline `<script>` and `<style>` and every `<script src>` (see below)                 |
| `SlotBlocks`                                                                                                                                                                                   | Renders plugin slot blocks (see [Slot Names](#slot-names))                                                                                        |
| `routes`                                                                                                                                                                                       | The route map, for links: `routes.storefront.products.$slug.show.href({ slug })`                                                                  |
| `customerAccountHome`                                                                                                                                                                          | Where sign-in sends a customer by default                                                                                                         |
| `cx`, `formatPrice`, `cartLineTotal`, `summarizeCartLines`, catalog display helpers, `resolveCatalogMediaUrl`, `parseShippingAddressSnapshot`, `LOCALE_LABELS`, `STOREFRONT_CATALOG_PAGE_SIZE` | Pure helpers                                                                                                                                      |

**Links and forms.** Use plain `<a href>` and `<form method="post">`. A form posts to its own page by default; the page's action handles it and the page re-renders (or redirects). Cart, wishlist, locale and currency forms post to their API routes, which redirect back to `returnTo`. Everything that changes data works without JavaScript.

**Scripts and styles.** Pages carry a Content Security Policy (report-only for now; see [upgrading](upgrading/remix-v3.md#content-security-policy-report-only)). Scripts run only with the request's nonce: write `<script nonce={getNonce(handle)}>` for an inline or external script, and the same on an inline `<style>`. Islands, `css()` mixins, stylesheets from the shop (`/_assets`) and Google Fonts, `https:` images, style attributes and Stripe.js need nothing. Inline event handlers (`onclick="…"`) and `javascript:` links are reported; use an island. A script from another host loads when a nonce'd script (an island) inserts it.

**Islands.** Put a component the browser must run (a select that submits on change, the Stripe payment form, a gallery) in `components/public/` and wrap it with `clientEntry`:

```jsx
// components/public/quantity-stepper.jsx
import { clientEntry, on } from 'remix/component';

export const QuantityStepper = clientEntry(
  import.meta.url,
  function QuantityStepper(handle) {
    let quantity = 1;
    return () => (
      <button
        type="button"
        mix={on('click', () => {
          quantity += 1;
          handle.update();
        })}
      >
        {quantity}
      </button>
    );
  }
);
```

The server renders an island like any component and the browser hydrates it from `/_assets/…`. Its props travel as JSON, so pass plain data (strings, numbers, arrays, plain objects), not functions, `Date`s or database rows, and translate labels on the server. Islands import only `remix/*`, other `public/` modules, and the packages in `bermooda.browserPackages`.

**Config.** Add a `tsconfig.json` with `"jsxImportSource": "remix/component"` and `"allowJs": true` (the shop's build reads it), set `"bermooda": { "contract": 2 }`, and list `remix` in `peerDependencies`.

---

## Porting a React theme

1. In `package.json`, set `bermooda.contract` to `2`, raise `bermooda.engine` to the first shop version with the Remix storefront (`>=0.14.0`), replace the `react`/`react-router` peer dependencies with `remix`, and drop React-only dependencies (e.g. `@stripe/react-stripe-js`, `clsx`: use `cx` from the SDK). Add `tsconfig.json` (above). Delete `routes.js` if the theme has one.
2. Rewrite each component as `(handle) => () => jsx`. Read props in the render function from `handle.props`. Replace hooks: `useT()` → `getT(handle)`, `useFormatPrice()` → `getFormatPrice(handle)`, `useLocale()` → `getLocale(handle)`, `useRouteLoaderData('storefront')` and `useLocation()` → `getStorefront(handle)`. `useState` becomes a variable in the setup function plus `handle.update()`, and only in an island.
3. Replace React Router: `<Link to>` → `<a href>`, `<Form>` → `<form>`, `useFetcher` submissions → plain forms (or an island), `useActionData()` → the `actionData` prop, `useNavigation()` pending states → an island if you need them.
4. Replace `className={clsx(…)}` with `cx(…)`, `dangerouslySetInnerHTML` with `innerHTML={unsafeHTML(html)}` (`remix/component`), and `onClick`/`onChange` with `mix={on('click', …)}` (islands only).
5. Move everything that runs in the browser into `components/public/` islands, and list the npm packages they import in `bermooda.browserPackages`.
6. Render slot blocks with `SlotBlocks` from `#/core/storefront/sdk` instead of `#/components/slot-blocks`.
7. Check every page on a dev shop (`npm run dev:server`), with JavaScript on and off. `@bermooda/theme-default` is the reference port.

---

## Page context

Prefer `loadStorefrontPageContext(request)` from `#/core/storefront/page-context.server`. It returns `{ themeId, locale, currency, themeSettings }` by resolving the active theme (`preloadStorefrontTheme`), request locale, and request currency in parallel, then loading persisted settings for the active theme manifest (`loadThemeSettings`). When the theme has no settings schema (or is unregistered), `themeSettings` is `{}`.

Storefront pages are Remix controllers in `app/routes/storefront/**`. `storefrontPage(name, { load, action, title, metaTags, account })` from `#/ui/storefront/page.server` builds one: `load` returns the props of the theme component `name` (with `themeId`, which picks the theme and is not passed on), or a `Response` (a redirect, or a 404 that renders `NotFoundPage`). The page functions live in `app/core/storefront/*.server.js`.

```js
import { createController } from 'remix/router';

import { loadHomePage } from '#/core/storefront/catalog.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

export default createController(routes.storefront.index, {
  actions: { index: storefrontPage('HomePage', { load: loadHomePage }).get },
});
```

A page with an `action` re-renders after a form post with the action's result as the `actionData` prop (or follows the `Response` it returns). Theme components never call loaders themselves.

---

## Prices and currency

**Money model.** Every amount (`priceCents`, `totalCents`, `balanceCents`, …) is an integer in _cents_: 1/100 of the currency's major unit, for **every** currency. `1999` USD is $19.99, and ¥1,000 is stored as `100000`. Zero-decimal currencies only hold whole units, so stored JPY cents are always a multiple of 100. Admin inputs and the gift-card and discount validators enforce this. Payment providers convert to ISO 4217 minor units themselves (`centsToMinorUnits` / `centsToMajorUnitString` in `#/core/currency/format`). Themes never convert.

**Formatting.** Use `formatPrice(cents, currency, locale)` from `#/core` (client-safe). It formats at the currency's own precision (`$19.99`, `¥1,000`, `KWD 12.340`) and falls back to a plain decimal instead of throwing on a bad currency or locale. In a theme component, `getFormatPrice(handle)` from `#/core/storefront/sdk` binds the active locale for you.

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

The default theme renders all 10 of these slots. Page functions fetch blocks on the server and pass a `slotBlocks` map into the theme component or shell that owns the slot. The storefront middleware loads `layout.header` / `layout.footer` for theme chrome (`getStorefront(handle).slotBlocks`); page-owned slots are loaded by the corresponding page functions.

Blocks are `remix/component` components and render on the server with the page. `SlotBlocks` from the SDK mounts each `{ pluginId, component }` entry and spreads optional `slotProps` into every block, so blocks can receive page-specific data like `product`, `cart`, `category`, or checkout state.

Example:

```jsx
import { SlotBlocks } from '#/core/storefront/sdk';

<SlotBlocks
  blocks={slotBlocks['product.afterDescription']}
  slotProps={{ product, locale, currency }}
/>;
```

---

## API Reference

Server functions are exported from `app/core/themes/index.server.js`. Theme-facing helpers: `defineTheme` from `#/core/themes/define`, and the storefront SDK `#/core/storefront/sdk`. `getStorefrontComponent` (`#/core/themes/storefront-components`) is for storefront pages, not themes.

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

**Synchronous.** Resolves a single component by name from a registered theme. Import from `#/core/themes/storefront-components` (not from the server registry). `renderStorefrontPage` calls it; pages rarely need to.

- Callers **must** pass `themeId` (from `loadStorefrontPageContext` or `preloadStorefrontTheme`).
- Returns `null` if `themeId` is missing/unknown or the component is not in `manifest.components`.
- There is **no** silent fallback to “first registered theme”.

```js
import { getStorefrontComponent } from '#/core/themes/storefront-components';

const Layout = getStorefrontComponent('Layout', themeId);
```

---

### `getSlotBlocks(slotName)`

Async. Returns an ordered array of `{ pluginId: string, component: unknown }` objects for the given slot, ordered by `Setting.pluginOrder`. The plugin order setting is TTL-cached (5 minutes, key `setting:pluginOrder`). Pass the array to the theme, which renders it with the SDK's `SlotBlocks`.

```js
import { getSlotBlocks } from '#/core/themes/index.server';

const blocks = await getSlotBlocks('home.hero');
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

For local development or CI environments, set the active theme directly in `db/seed.js`:

```js
await upsertSetting(db, 'activeTheme', '@bermooda/theme-aurora');
```

Then re-run the seed:

```
npm run seed
```

The TTL / preload caches will expire within their windows, or restart the dev server to pick up the change immediately.

---

## Notes and Constraints

- **Relative sibling imports.** Theme files must not import each other via `#/themes/…`; use relative paths. Keep `#/…` for core app modules.
- **Runtime entry.** Theme `index.js` imports `defineTheme` from `#/core/themes/define`, not from the server-only registry.
- **Server-only registry.** Theme code never imports `app/core/themes/index.server.js` or any other `*.server` module; the asset server refuses to send them to the browser.
- **Own npm dependencies.** Themes may list packages in `package.json` `dependencies`. Install them into the theme folder (`npm install` in that directory — the CLI and `npm run extensions:install` / `extensions:install-deps` do this). Prefer `peerDependencies` for shared shop libraries (`remix`). Packages an island imports in the browser also go in `bermooda.browserPackages`. Themes run from source at runtime and resolve their own packages from `app/themes/<slug>/node_modules`, so those nested installs must exist wherever the shop runs (the Docker image keeps them). `extensions:install-deps` uses `npm ci` when the theme ships a `package-lock.json` and skips dependency lifecycle scripts (`--ignore-scripts`) unless the shop operator sets `BERMOODA_EXTENSION_INSTALL_SCRIPTS` (`1` / `true` / `all`, or a comma list such as `themes/default`; Docker: `--build-arg`). A theme cannot opt itself in. See [Plugin npm dependencies](plugins.md#plugin-npm-dependencies).
- **In-memory registry.** The registry is process-local. In a multi-process deployment (e.g. multiple Node workers) every process registers themes independently at startup from the same source files, so the registry is consistent across processes without any shared state.
- **Single-process activeTheme caches.** `resolveActiveTheme` / `preloadStorefrontTheme` use in-process TTL caches. Multi-instance deploys may lag until each process’s TTL expires (or restart), even though the activating process busts its own cache immediately.
- **i18n catalogs.** `loadMessages` merges core + active theme slug + plugins in `pluginOrder ∩ enabledPlugins`. `setActiveTheme` and plugin enable/order changes bust the `i18n:` cache prefix. The storefront layout sends `loadStorefrontMessages(locale)`, which is the same catalog minus the `admin.*` namespace (flat `admin.x` keys or a nested `admin` object), so theme strings must not use `admin.` keys. Locale resolution and the `<html lang>` attribute follow the storefront layout's resolved `locale`; see [docs/i18n.md](i18n.md).
- **No npm-package themes in v1.** Themes must live under `app/themes/<slug>/` as local folders with package-style metadata. External theme packages installed via npm are not supported in the current version.
- **Testing.** The `__resetRegistry()` export is provided exclusively for test teardown. Do not call it in production code.
