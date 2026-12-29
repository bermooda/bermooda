# Upgrading to Remix v3

bermooda is moving from React Router 7 to [Remix v3](https://github.com/remix-run/remix) in phases ([migration plan](../superpowers/plans/2026-12-03-remix-v3-migration.md)). Each phase that changes something shop owners, theme authors or plugin authors depend on adds a section here. Read the sections for every release you skip.

bermooda is below 1.0, so these changes ship as minor releases, not major ones. Check this page before updating across a minor version.

## Update the CLI first

Update `@bermooda/cli` before you update a shop (`npm install -g @bermooda/cli@latest`). The CLI supports shops on both layouts. `bermooda update` merges the new files and, when the update moves a shop onto the Remix server, warns about anything on the list below that still needs doing.

## Phase 1: Remix server in front of React Router

A Remix v3 server (`server.js`) now receives every request. It serves static files, compresses responses, writes one access-log line per request, and turns unhandled errors into a logged and alerted `500`. It forwards everything else to the React Router app, which renders the same pages as before. Pages, the API, and the admin look and behave the same.

### Shop owners

- **Node.js 24.3 or later.** `package.json` sets `engines.node` to `>=24.3`, which the `remix` package requires.
- **Themes and plugins must set `"type": "module"`** in their `package.json`. The server runs them from source with Node, and Node treats `.js` files in any other package as CommonJS. Without the field the server stops at startup with an error that names the package. Update `@bermooda/theme-default` and `@bermooda/plugin-resend` to their latest versions, which have the field. For other extensions, update them or add the field yourself.
- **`npm start` runs `server.js` from source**, not only the build. It loads `app/core`, `app/libs`, `app/utils`, `app/emails`, `bermooda.config.js`, and the installed themes and plugins (with their own `node_modules`) directly, and the React Router bundle from `build/server`. Deploy the whole checkout after `npm run build`, not just `build/`.
- **`bermooda.config.js` is read at startup**, no longer copied into the build. A config change needs a restart, not a rebuild.
- **`.env` is loaded by Node** (`node --env-file-if-exists=.env`). As with `dotenv` before, variables already set in the environment win over the file.
- **`PORT` and `HOST`** still choose where the server listens (default port `3000`, all interfaces).
- **Removed dependencies:** `@react-router/serve`, `isbot`, and `dotenv`. If you run the server another way than `npm start` (a process manager calling `react-router-serve` directly, for example), switch it to `npm start`.
- **Bots get the same HTML as browsers.** Every page now renders fully before it is sent. The streaming path for browsers is gone.
- **Docker:** the image keeps `app/` (including the generated Prisma client and the installed extensions with their nested `node_modules`), `server.js`, `bermooda.config.js`, and `scripts/node-loader/`. Rebuild your image; the `CMD` is still `npm start`.
- **Development:** `npm run dev` (with 1Password `op run`) and `npm run dev:server` (without) start the same server with Vite in middleware mode. `npx react-router dev` no longer starts the shop's server: use `npm run dev:server` or `bermooda dev`.

### Theme and plugin authors

- Add `"type": "module"` to `package.json` (see above). It changes nothing under Vite.
- Your package's own dependencies in `app/themes/<slug>/node_modules` or `app/plugins/<slug>/node_modules` are now resolved at runtime, not bundled into the server build. Ship a `package-lock.json` so `npm run extensions:install-deps` installs the same versions everywhere.
- Your components and route modules are still React. Theme and plugin contract v2 (Remix components) comes in later phases and gets its own section here.

## Phase 2: REST APIs, webhooks and auth on Remix handlers

The REST APIs (`/api/v1/*`, `/api/admin/v1/*`), payment webhooks, the Better Auth endpoints, `/health`, `/robots.txt`, `/sitemap.xml` and the locale and currency switchers are served by native Remix handlers. Their responses stay the same except for the changes listed here.

### API clients

- **`POST /api/admin/v1/products` requires `title` and `locale`.** A request without them used to create an empty, untitled product. It now gets `400` with `code: "PRODUCT_INVALID"`.
- **`PATCH` and `DELETE /api/v1/cart/:token/lines/:lineId` answer `404` for a line that is not in the cart**, with `code: "LINE_NOT_FOUND"`. They answered `500` before.
- **`GET /api/v1/catalog` and `GET /api/v1/search` accept invalid `page` and `limit` values** (`page=abc`, `limit=-1`) the way the other list endpoints do: they fall back to the defaults or clamp to 1–100. They answered `500` before.
- **`GET /webhooks/:provider` answers `405` with `Allow: POST`** (it answered `400`). Methods other than `POST` get the same `405`.
- **`POST /api/admin/v1/setup/admin` answers `401 SETUP_TOKEN_REQUIRED` once onboarding is closed** when the shop has no `SETUP_TOKEN`. It answered `409` before. With a valid token it still answers `409` after setup.
- **A method a URL does not handle gets `405` with an `Allow` header**, as plain text (`Method Not Allowed: GET`). Before, `GET` on a URL that only takes `POST` answered `400 {"message": "Unexpected Server Error"}`, and other wrong methods answered `405` with a JSON body and no `Allow`. Clients that matched on those bodies should check the status instead.
- **`OPTIONS`** on these URLs answers `405` too (React Router ran the `GET` handler).
- **`/health` no longer returns the database error in its `500` body** (the `error` field is gone). The error is in the server log.

### Shop owners

- **Rate limits key on the socket address** when no trusted proxy header names the client. With `TRUST_PROXY=0` (no proxy in front of the app), each client now gets its own bucket instead of all clients sharing one. Behind proxies nothing changes: set `TRUST_PROXY` to their number, as before.

### Plugin and custom code authors

These helpers changed with the move to Remix handlers. Only code that imports them directly is affected; no bundled theme or plugin does.

- `adminApiKeyMiddleware`, `adminApiAuditMiddleware` (`#/core/api-keys/…`), `adminAuthMiddleware` and `customerAuthMiddleware` (`#/libs/auth/…`) are Remix middleware: `(context, next)`, read the request from `context.request`, and return their error responses instead of throwing them.
- `adminApiKeyContext`, `adminAuthContext` and `customerAuthContext` are Remix context keys (`createContextKey` from `remix/router`); read them with `context.get(key)` in a Remix handler.
- `requireAdminApiScope(scope)` returns action middleware that answers `403`; it used to be called as `requireAdminApiScope(context, scope)` inside a loader or action and threw.
- `adminAuthHandlerMiddleware` and `customerAuthHandlerMiddleware` are now `adminAuthHandler` and `customerAuthHandler`.
- `requireMethod`, `requireOneOfMethods` and `methodNotAllowedResponse` (`#/libs/api/…`) are gone: the router answers methods a route does not define.

### Theme authors

- **Post to `/api/set-locale` and `/api/set-currency` with a plain `<form method="post">`**, not a React Router fetcher (`useFetcher`, `fetcher.Form`). The Remix handlers save the choice and redirect to the form's `returnTo` field; they do not answer the `.data` requests a fetcher sends, so a fetcher-based switcher does nothing. To submit when the select changes, call `event.currentTarget.form.requestSubmit()`. A plain form works with bermooda 0.13 as well. `@bermooda/theme-default` 0.2.1 and earlier use a fetcher; its next release fixes the switchers.

## Phase 3: Rendering foundation and emails

### Shop owners

- **`npm run build` also builds `build/styles/app.css`** with the Tailwind CLI (`npm run build:css`), the stylesheet of pages rendered by Remix. If your deployment runs `react-router build` directly instead of `npm run build`, add `npm run build:css` after it.
- **Unhandled errors show an error page to browsers.** A request that accepts HTML now gets the same "Oops!" page the React app shows (with the message and stack in development) instead of a plain-text `Internal Server Error`. API clients that do not ask for `text/html` still get the plain text. The status stays `500`, and the error is logged and alerted as before.
- **`/_assets/*` is reserved** for the browser modules and styles of Remix pages. A page, redirect or proxy rule of your own on that path no longer reaches the shop.
- **Email templates are `remix/component` now** (`app/emails/`), rendered with `renderToString`; the `@react-email/*` packages are gone. The emails themselves are unchanged (their HTML was snapshotted before and after). If you edited a template, port your change: components are setup functions that return a render function (`function Footer(handle) { return () => <p>{handle.props.text}</p>; }`), the shared layout is `EmailLayout` in `app/emails/components/layout.jsx`, and `deliver()` takes `template` and `props` instead of a `react` element. See `app/emails/README.md`.
- **`/dev/ui` is reserved outside production** for the UI kit's fixture pages. Production does not serve it.

### Runtime discovery of themes and plugins

The server finds themes, plugins and message catalogs at startup by reading `app/themes/*/`, `app/plugins/*/` and the catalog folders with `fs`, and loads extension modules with `import()`. It no longer uses Vite's `import.meta.glob`. The folder layout, `package.json` fields, slug checks and skip rules stay the same.

#### Shop owners

- **An incompatible theme or plugin is no longer imported.** Discovery reads `package.json` first and skips an extension whose `bermooda.engine` does not match this version before loading any of its code. Before, it imported the extension and then skipped it, so an incompatible extension that failed to import stopped the server.
- **A theme or plugin that fails to import still stops the server**, as do a duplicate slug and a folder without `package.json`. The error now comes from `whenReady()` in `server.js`.
- **Symlinked extension folders** under `app/themes/` and `app/plugins/` are discovered like copied ones.

#### Theme and plugin authors

- **`import.meta.glob` is not available to server code.** The Node loader supported it since Phase 1 for the platform's own discovery; that is gone. Read files with `fs` or import them by name instead. Browser code bundled by Vite (React components) can still use it until Phase 6.
- **Plugin route files are merged by path at startup.** The dispatchers use one registry: each descriptor of `admin/routes/index.server.js` (and `storefront/routes/index.server.js`) gets the `Component` of the descriptor with the same path in `admin/routes.client.js` (and `storefront/routes.client.js`). List the same paths in both files, as before. A `Component` in `index.server.js` is ignored, and a path only `routes.client.js` lists is not served, both as before; they change when the dispatchers move to Remix (Phase 4 and 5).

#### Custom code

Only code that imports these modules directly is affected; no bundled theme or plugin does.

- `discoverThemes()` (`#/core/themes/index.server`) and `discoverPlugins()` (`#/core/plugins/index.server`) are async. `registerBuiltins()` starts them and `whenReady()` waits for them, so a script that calls `registerBuiltins()` must `await whenReady()` before it reads the theme or plugin registry.
- `#/core/plugins/admin-routes` and `#/core/plugins/storefront-routes` are gone. Import `resolvePluginAdminRoute` and `resolvePluginStorefrontRoute` from `#/core/plugins/routes` (on the server, `#/core/plugins/index.server` still re-exports them).
- `#/core/extensions/discovery` (the glob pairing helpers) is now `#/core/extensions/glob` (removed in Phase 4). Server discovery is `#/core/extensions/discovery.server` (`listExtensions`, `readJsonCatalogs`).

## Phase 4: Storefront and theme contract v2

The storefront and the theme and plugin UI contract move to Remix in several releases. This section grows with each of them.

### The `bermooda.contract` field

Themes and plugins can now declare which component model they are written for, in `package.json`:

```json
{
  "bermooda": {
    "slug": "aurora",
    "engine": ">=0.1.0",
    "contract": 2
  }
}
```

`1` means React components; a package without the field is contract 1. `2` means `remix/component` components. bermooda is below 1.0, so a semver `bermooda.engine` range cannot tell the two apart; this field can.

#### Theme and plugin authors

- **The storefront move (below) enforces the field.** Declare `2` once your package is ported ([themes](../themes.md#porting-a-react-theme), [plugins](../plugins.md#porting-a-react-plugin)).
- **From the storefront move on, contract-1 themes and contract-1 plugins with UI (`blocks`, admin or storefront routes) are skipped** at startup, before any of their code is imported. Server-only plugins (hooks, providers, settings) need no field and keep working, `@bermooda/plugin-resend` included.
- A `bermooda.contract` other than `1` or `2` makes the package malformed: it is logged and skipped like other malformed packages.

#### Shop owners

- **Admin → Themes lists the installed themes that were not loaded**, and why: a `bermooda.engine` range this shop does not satisfy, or a malformed package. Before, only the server log said so. After the storefront move, React (contract 1) themes show up there too.

### The storefront on Remix (0.14)

Every storefront page is now a native Remix handler that renders the active theme on the server with `remix/component`. React Router serves only the admin (`/admin/*`) until Phase 5. Themes and plugin UI must be contract 2.

#### Shop owners

- **Install `@bermooda/theme-default` 0.3 (or another contract-2 theme) together with this release**: after `bermooda update`, run `bermooda theme update @bermooda/theme-default`. `bermooda update` (CLI 1.5 and later) lists every installed theme and plugin the shop will skip. A React theme is skipped at startup and listed on Admin → Themes; until a contract-2 theme is active, storefront pages answer `503 Storefront unavailable`.
- **Plugins with storefront or admin UI must be contract 2**: a React plugin with blocks or pages is skipped at startup (logged as "Skipping incompatible plugin"). Server-only plugins such as `@bermooda/plugin-resend` keep working.
- Customer sign-in, sign-up and password reset now post to the storefront pages (`/account/login`, …), which call the auth API on the server; they work without JavaScript. Signing out now also clears the session cookie in the browser.
- Unknown URLs, including ones with several path segments, get the theme's 404 page with status 404 (before, multi-segment URLs got the generic React Router 404). A product, category, collection or CMS page that does not exist also renders the theme's 404 page now, instead of the generic error page.
- Plugin slot blocks no longer disappear after the page loads: they render on the server.

#### Theme authors

The [theme guide](../themes.md#contract-2-remixcomponent) has the contract and a [porting checklist](../themes.md#porting-a-react-theme). In short:

- Declare `"contract": 2` and `"engine": ">=0.14.0"`, add a `tsconfig.json` with `"jsxImportSource": "remix/component"`, and list npm packages your islands load in `bermooda.browserPackages` (installed in the theme's own `node_modules`, or in the shop's).
- Components are `remix/component` components and render on the server. Everything they need from bermooda comes from `#/core/storefront/sdk` (`getT`, `getFormatPrice`, `getStorefront`, `SlotBlocks`, `routes`, the display helpers). Interactive parts are islands (`clientEntry`) in `public/` folders.
- **Props are unchanged** (page data, `themeSettings`, `slotBlocks`), with two additions: after a form POST the page gets the action's result as `actionData`, and account pages get `customer`. Layout data (menus, locale and currency choices, the layout slot blocks, the current URL) comes from `getStorefront(handle)` instead of `useRouteLoaderData('routes/storefront/_layout')`.
- The auth pages post `email`/`password` (sign-in, with `returnTo`), `name`/`email`/`password` (sign-up), `email` (forgot password) and `token`/`password`/`confirmPassword` (reset) to their own URL; the browser auth client is not available to themes.
- `getStorefrontComponent(name, themeId)` is synchronous and server-only; the lazy theme chunks are gone.

#### Plugin authors

The [plugin guide](../plugins.md#contract-2-remixcomponent) has the details and a [porting checklist](../plugins.md#porting-a-react-plugin):

- Plugins with `blocks` or admin or storefront routes declare `"contract": 2`. Blocks and pages are `remix/component` components rendered on the server.
- A route descriptor may now carry its `Component` itself (`routes/index.server.js`); `routes.client.js` is still read and merged by path. Storefront pages receive `{ loaderData, actionData, params }`; `params` keeps `pluginId` and `*` (the rest of the path).
- **The admin renders plugin pages and admin slot blocks as static HTML** until it moves to Remix (Phase 5): no islands or event handlers there, and admin pages receive `{ loaderData, params }` (no `actionData`). Storefront pages and blocks support islands.

#### Custom code

- The React Router storefront route modules, `app/routes/404.jsx` and `#/core/storefront/react-router.server` are gone; storefront handlers are in `app/routes/storefront/**.js`, page rendering in `#/ui/storefront/page.server`.
- `#/core/extensions/glob` is gone, and so is the browser glob over plugin `routes.client.js` files.
- `getAdminSlotBlocks(slotName, slotProps)` and `getAdminSlotBlocksMap(slotNames, slotProps)` (`#/core/admin/slots/index.server`) return `{ pluginId, html }`, rendered with the slot props; `#/components/slot-blocks` renders that HTML.
- `createAppRouter` takes a `notFound` handler (the storefront 404 page by default).
- `#/libs/auth/customer-client` (the browser customer auth client) is gone, and the shop no longer depends on `@stripe/react-stripe-js` or `@stripe/stripe-js`: the Stripe island ships with the theme.
- `parseShippingAddressSnapshot` also reads the order field `shippingAddressJson`, so order pages show the shipping address.

## Phase 5: The admin on Remix

The admin moves to Remix one nav group at a time. Its design does not change. Until the last group moves, the admin pages that are still React keep working inside the React shell; this section grows with each group.

### Sign-in and password pages

`/admin` (sign-in, and onboarding before the first admin exists), `/admin/login`, `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-2fa` and `/admin/logout` are Remix pages.

#### Shop owners

- **Admin sign-in works without JavaScript.** The form posts to `/admin`, which signs in on the server and redirects to `returnTo` (admin URLs only) or the dashboard, or to `/admin/verify-2fa` for accounts with two-factor authentication. After a failed sign-in the page shows the error with the email filled in and the password field empty.
- **A password reset link that is unknown or already used** now says the token is invalid or expired. It said "Something went wrong" and sent an error alert before.
- The two-factor page sends the code when it loads, verifies it and resends it (60-second cooldown) as before, from the browser through the admin auth API (`/admin/auth/two-factor/*`).
- Sign-in attempts count toward the `auth` rate limit, as before. Password reset requests and new passwords posted to `/admin/forgot-password` and `/admin/reset-password` now count toward it too.

#### Custom code

- The React route modules `app/routes/admin/{index,login,logout,forgot-password,reset-password,verify-2fa}.jsx` and `app/routes/admin/public/_layout.jsx`, and `#/components/auth/auth-layout`, `#/components/auth/otp-input` and `#/components/ui/logo` are gone. The pages are in `app/ui/admin/` (`auth-pages.jsx`, `auth-layout.jsx`, `logo.jsx`, `public/alert.jsx`, `public/verify-2fa-form.jsx`), their handlers in `app/routes/admin/*.js` (group: `app/routes/admin/_public-layout.js`).
- `authenticate()` (`#/libs/auth/admin/index.server`) redirects to sign-in with React Router's `redirectDocument`, so a React admin page whose session expired loads the Remix sign-in page as a document.
- React admin code that links to one of these URLs needs a document load (`<Link reloadDocument>` or a plain `<a>`): React Router no longer knows them.

### The admin shell and the security page

The signed-in admin chrome (sidebar, user menu, color mode, mobile drawer, command palette) is rendered by Remix for the pages that moved; `/admin/security` is the first. Pages that are still React keep the React chrome, which looks the same.

#### Shop owners

- **Admin → Security works without JavaScript**: turning two-factor sign-in on or off posts the form to the page. The backup codes show after enabling, as before.
- Moving between a Remix admin page and a React one loads the whole page instead of navigating in place. Nothing else changes.

#### Custom code

- `#/libs/auth/admin-client` (the browser admin auth client) and `#/libs/auth/client-base` are gone. Use the admin auth API (`/admin/auth/*`) with `fetch`, or a server form action.
- The admin nav config (`#/components/admin/nav-config`) names its icons: groups and items have `icon: 'CubeIcon'` (a Heroicons outline name) instead of `Icon: CubeIcon`.
- `adminAuthMiddleware` also puts `twoFactorEnabled` into `adminAuthContext`.
- `app/routes/admin/security.jsx` is now `app/routes/admin/security.js`, with the view in `app/ui/admin/security-page.jsx`. Signed-in Remix admin pages render with `renderAdminPage(context, Page, props)` from `#/ui/admin/page.server`, and link to other admin pages through `adminLinkProps(href)` from `#/ui/admin/remix-paths`.

### Dashboard, reports and read-only lists

`/admin/dashboard`, `/admin/audit-log`, `/admin/reports` (with `/admin/reports/export` and `/admin/reports/schedules/new`), `/admin/reviews`, `/admin/back-in-stock` and `/admin/wishlists` are Remix pages in the Remix shell.

#### Shop owners

- **These pages work without JavaScript**: filters, search, status pills and paging are links and GET forms, and the row actions (approve, reject, delete, remove, run now) post the form and return to the same list, filters and page included.
- **Plugin blocks in the `dashboard.widgets` slot render as Remix components**, so their islands work on the dashboard. A block that throws or renders nothing is left out (and logged), as before.
- An export link for an unknown run or an invalid request still answers `404` or `400` with the error page.

#### Plugin authors

- `dashboard.widgets` blocks receive the same props as before (`totalOrders`, `totalRevenueCents`, `abandonedCheckouts`, `lowStockCount`, `recentOrders`). The other admin slots (`order.detail`, `customer.detail`, `product.editor`) stay static HTML until their pages move.

#### Custom code

- The React route modules of these pages and `#/components/admin/scheduled-export-editor` are gone. The handlers are `app/routes/admin/{dashboard,audit-log}.js`, `app/routes/admin/reports/{index,export}.js`, `app/routes/admin/reports/schedules/new.js` and `app/routes/admin/{reviews,back-in-stock,wishlists}/index.js`; the views are in `app/ui/admin/`.
- The admin list components have Remix ports in `app/ui/admin/` (`table`, `card`, `stat`, `badge` with `OrderStatusBadge`, `empty-state`, `toolbar`, `pagination`, `filter-pills`, `search-field`, `breadcrumbs`); the React ones stay for the pages that have not moved. `Pagination` takes the list's query string (`search`) instead of `onPageChange`, and `FilterPills` options are links (`href`).
- `getAdminSlotBlockComponents(slotName, slotProps)` (`#/core/admin/slots/index.server`) returns the blocks of a slot that render, as `{ pluginId, component }`, for Remix admin pages; `AdminSlotBlocks` (`#/ui/admin/slot-blocks`) renders them.
- `REMIX_ADMIN_PAGES` and `isRemixAdminPage(href)` (`#/components/admin/nav-config/remix-pages`) list the admin pages Remix serves, for React code that links to them: the React shell's nav links and command palette load those pages as documents. A test keeps the list equal to the Remix route map.

### Customers, customer groups, companies, price lists, gift cards and discounts

The lists, editors and detail pages under `/admin/customers` (with `/admin/customers/search`), `/admin/customer-groups`, `/admin/companies`, `/admin/price-lists`, `/admin/gift-cards` and `/admin/discounts` are Remix pages in the Remix shell.

#### Shop owners

- **Saving, adding and deleting post the form**: the editors and detail pages show the same success and error messages as before. An unexpected error (a database failure, say) now shows as an error message on the form instead of the error page.
- The discount list's activate and delete buttons post the form and return to the same list, search and page included.
- Delete and erase still ask with the browser's confirmation dialog.
- The member picker of customer groups and companies searches customers as you type, as before; arrow keys, Enter and Escape work in it.

#### Plugin authors

- `customer.detail` blocks render as Remix components on the customer page, so their islands work there, and receive the same `customer` prop. A block that throws or renders nothing is left out.

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/{customer,customer-group,company,price-list,gift-card,discount}-editor`, `#/components/admin/customer-member-combobox` and `#/components/admin/form/combobox` (it had no other user). The handlers are in `app/routes/admin/{customers,customer-groups,companies,price-lists,gift-cards,discounts}/` (`index.js`, `new.js`, `$id.js`, and `customers/search.js`); the views are `app/ui/admin/*-page.jsx`.
- `GET /admin/customers/search` still answers `{ customers: [{ id, email, name }] }` for `q`, `limit` and repeated `exclude`; it now needs an admin session through the Remix admin middleware (a signed-out request redirects to sign-in, as before).
- New shared admin pieces: `NewLink` (`#/ui/admin/primary-link`), `EditorActions` and `BackLink` (`#/ui/admin/editor-actions`), and the islands `ConfirmButton`, `CustomerPicker`, `DiscountTypeFields`/`DiscountTypeLabel` and `GiftCardAmountFields` in `app/ui/admin/public/`.

### Categories, collections, pages, menus and channels

The lists and editors under `/admin/categories`, `/admin/collections`, `/admin/pages`, `/admin/menus` and `/admin/channels` are Remix pages in the Remix shell.

#### Shop owners

- **Reordering categories** works as before, by dragging a row's grip or with the keyboard (focus the grip, Space or Enter to pick it up, arrow keys to move it among its siblings, Space or Enter to drop, Escape to cancel). A drop saves the order and the list comes back with the new positions.
- **Locale tabs** in the category and page editors switch the fields shown, as before. The page editor saves the shown locale only, as before, and stays on it after saving; each locale's fields keep their own values while you switch.
- **Menus**: the menu pills now always show the chosen menu's items (the editor could keep the previous menu's items until a reload). Items are reordered by drag or keyboard, as categories are.
- Collections and channels: an unexpected error while saving shows as an error message on the form instead of the error page. Delete still asks with the browser's confirmation dialog.

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/{category,collection,page,channel}-editor`. The handlers are in `app/routes/admin/{categories,collections,pages,menus,channels}/`; the views are `app/ui/admin/*-page.jsx`.
- `#/core/collections` has `parseCollectionAdminForm(formData)` and `loadCollectionAdminEditorOptions(selectedProductIds)`, the form parsing and options the collection editor routes used to inline.
- Moved to `app/ui/admin/public/` so islands can render them: `FormSection` (`#/ui/admin/public/form-section`) and `Badge` (`#/ui/admin/public/badge`; `#/ui/admin/badge` still exports it).
- `createSortable` (`#/ui/public/sortable`) is the reorder behavior of the kit `SortableList`, for islands that render their own rows. New admin islands: `CategoryTree`, `LocaleTabs`, `CollectionItemsSection`/`CollectionTypeBadge` and `MenuItems`; `SlugField` and `SeoFields` are ported to `#/ui/admin/slug-field` and `#/ui/admin/seo-fields`.
- Kit icons render their paths as `<path>` elements instead of `innerHTML` (same markup), so an icon can be passed to an island, as children or inside other props.

### Settings, API settings and loyalty

`/admin/settings` (with `/admin/settings/users/new`), `/admin/api-settings` (with `keys/new` and `webhooks/new`) and `/admin/loyalty` are Remix pages in the Remix shell.

#### Shop owners

- **The settings tabs work as before.** Each section saves on its own; after a save, or an error, the page comes back on the section you saved.
- **Inviting staff and changing a staff member's role work again.** Both failed with "Forbidden", for admins too: the signed-in admin's role never reached the permission check.
- **The admin language switcher works again.** It showed an error page instead of switching.
- **A form that fails to save keeps what you typed** on every admin page on Remix (the editors from the earlier admin releases included, and the sign-in form). They came back empty after an error message.
- A new API key is shown once, with its copy button, as before. Revoking a key and deleting a webhook still ask with the browser's confirmation dialog.

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/settings/*`, `#/components/admin/admin-user-editor`, `#/components/admin/api-key-editor` and `#/components/admin/webhook-editor`. The handlers are in `app/routes/admin/{settings,api-settings,loyalty}/`; the views are `app/ui/admin/{settings,api-settings,loyalty}-page.jsx`.
- **`session.user.role` is set for admin sessions** (`'admin'` or `'staff'`); it was `undefined`. The admin Better Auth instance declares it as an additional user field that clients cannot set.
- **`ErrorAlert` and `SuccessAlert` render an empty hidden `<div>` without a message.** Render them unconditionally and pass `null` for no message (`message={saved ? t('…') : null}`), so the form after them is kept when the alert appears.
- `Table` and its parts moved to `#/ui/admin/public/table` (from `#/ui/admin/table`) so islands can render them.
- New admin islands in `app/ui/admin/public/`: `PanelTabs` (tabs over server-rendered `[data-tab-panel]` sections), `SaveButton`, `EnabledDefaultTable`, `TaxFields`, `ShippingZones`, `SeoImageUploader`, `AutoSubmitSelect` and `CopyButton`. `NewLink` takes an `icon`.

### Themes, plugins and plugin admin pages

`/admin/themes`, `/admin/plugins` and the plugin admin pages (`/admin/plugins/<slug>/*`) are Remix pages in the Remix shell.

#### Shop owners

- The themes and plugins pages work as before. Plugin blocks are reordered on the "Block order" tab by dragging a row's grip or with the keyboard (focus the grip, Space or Enter to pick it up, arrow keys to move it, Space or Enter to drop, Escape to cancel). A drop saves the order, and the page comes back on that tab.
- A plugin's settings page keeps what you typed when saving fails, and a saved password is still never shown.

#### Plugin authors

- **Plugin admin pages are Remix pages, not static HTML.** The route `Component` renders in the admin with `{ loaderData, actionData, params }`:
  - Its islands hydrate; put them in a `public/` folder, for example `admin/public/`.
  - `actionData` is what the route's `action` returned. A `Response` from `action` or `loader` (a redirect, say) passes through.
  - `params` are unchanged: `pluginId`, the rest of the path as `*`, and the route's own params.
- A component that throws or renders nothing is left out and logged, as before.
- A POST to an unregistered plugin answers `404`. A POST to a route without an `action` answers `405` with `Allow: GET, HEAD`.
- Blocks in the `order.detail` and `product.editor` slots stay static HTML until those pages move (5.5a and 5.6a).

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/plugin-settings-form` and the React `#/components/admin/sortable-list` (it had no other user; use `SortableList` from `#/ui/public/sortable-list` or `createSortable` from `#/ui/public/sortable`). The handlers are in `app/routes/admin/{themes,plugins}/`; the views are `app/ui/admin/{themes,plugins,plugin}-page.jsx`.
- New admin island `PluginOrder` (`app/ui/admin/public/plugin-order.jsx`).
- `PendingButton` takes `spinner: false`: the button only disables while its submission runs.
- `REMIX_ADMIN_PAGES` patterns may end in an optional `(/*name)` tail, as route patterns do.

### Orders, returns and documents

`/admin/orders`, `/admin/orders/:id`, `/admin/returns` and the PDF downloads `/admin/orders/:id/documents` (invoice) and `/admin/shipments/:id/documents` (packing slip) are served by Remix, in the Remix shell.

#### Shop owners

- The order list, the order detail and the returns list work as before. Picking a status in the order list's filter keeps the search; the returns status pills are links.
- An order action that fails (an invalid status change, a refund that cannot be created) shows a message above the sections, as before, and the forms keep what you typed.

#### Plugin authors

- **Blocks in the `order.detail` slot render as Remix components**, as on the dashboard and the customer page: their islands hydrate. They get `{ order }`, as before. Only `product.editor` blocks stay static HTML (until 5.6a).

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/order-status-badge`, `#/components/admin/return-status-badge` and `#/components/admin/filter-pills` (no users left). The Remix badges are `OrderStatusBadge` and `ReturnStatusBadge` in `#/ui/admin/badge`; the pills are `FilterPills` in `#/ui/admin/filter-pills`.
- The handlers are in `app/routes/admin/{orders,returns,shipments}/`; the views are `app/ui/admin/{orders,returns}-page.jsx`.
- `filterHref(url, name, '')` now removes the filter from the URL instead of setting it empty.
- `AutoSubmitSelect` takes `form` (the id of a form outside the select) and `ariaLabel`.
- Links to the PDF downloads carry `data-rmx-document`, as a download must load as a document.
- A failed order action re-renders the page with `400` (React answered `200`). An unknown order answers the `404` page.

### Quotes, subscriptions and inventory

`/admin/quotes`, `/admin/quotes/new`, `/admin/quotes/:id`, `/admin/subscriptions`, `/admin/subscriptions/new`, `/admin/subscriptions/:id`, `/admin/inventory` and `/admin/inventory/new` are served by Remix, in the Remix shell.

#### Shop owners

- The quote, subscription plan and inventory pages work as before.
- A form that cannot be saved because of a problem on the server now says "Could not create quote." (or plan, or location) instead of the technical error. Validation messages, such as a missing plan name, are unchanged.
- A location code that is already taken shows "A record with that value already exists." and keeps what you typed. It used to show the error page.

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/quote-editor`, `#/components/admin/subscription-plan-editor` and `#/components/admin/inventory-location-editor`. The views are `app/ui/admin/{quotes,subscriptions,inventory}-page.jsx`; the handlers are in `app/routes/admin/{quotes,subscriptions,inventory}/`.
- New `adminFormErrorMessage(err, { message, source, metadata })` in `#/libs/api/admin-ui/index.server` gives the message an admin form shows for a failed save; errors other than domain and duplicate errors are logged and alerted.
- A failed save re-renders the form with `400` (React answered `200`). An unknown quote or plan answers the `404` page.

### Products

`/admin/products`, `/admin/products/new`, `/admin/products/:id` and `/admin/products/:id/merchandising` are served by Remix, in the Remix shell.

#### Shop owners

- The product list, the product editor and the merchandising page work as before.
- An uploaded image shows in the media grid right away (it used to appear after a reload), and switching language tabs keeps what you typed.
- After you save, the page scrolls to the top, where the "Saved" or error message is.
- A failed upload shows its reason (for example a missing file) or "Upload failed." instead of the technical error. A product that does not exist shows the "not found" page instead of the error page.

#### Plugin authors

- **Blocks in the `product.editor` slot render as Remix components**: their islands hydrate, like the other admin slots. They get `{ product, mode }`, as before. Blocks no longer need to work as static HTML.

#### Custom code

- The React route modules of these pages are gone, and so are `#/components/admin/product-editor` and the React admin components that had no users left: `#/components/admin/{badge,empty-state,pagination,search-field,seo-fields,slug-field,stat,table,toolbar}`. The views are `app/ui/admin/products-page.jsx` and the islands in `app/ui/admin/public/`; the handlers are in `app/routes/admin/products/`.
- `getAdminSlotBlocks` and `getAdminSlotBlocksMap` (`#/core/admin/slots/index.server`) and `#/components/slot-blocks` are removed; use `getAdminSlotBlockComponents` and `AdminSlotBlocks` (`#/ui/admin/slot-blocks`).
- `#/utils/slugify` moved to `#/ui/public/slugify`, and the Remix `SlugField` from `#/ui/admin/slug-field` to `#/ui/admin/public/slug-field`.
- The Remix `LocaleTabs` (`#/ui/admin/public/locale-tabs`) takes `shownClass`, a class the shown panel carries in place of `hidden`.
- New `isDomainError(err)` in `#/libs/api/admin-ui/index.server`: true for an error whose `code` is a domain code (UPPER_SNAKE, not a Prisma, Node, undici or SQLite code).
- A failed action re-renders the page with `400` (React answered `200`). An unknown product answers the `404` page.

### Marketing, import, point of sale, and the end of the React admin

`/admin/marketing`, `/admin/marketing/segments/new`, `/admin/marketing/campaigns/new`, `/admin/marketing/sequences/new`, `/admin/import` and `/admin/pos` are served by Remix. Every admin page is now a Remix page, in the Remix shell; React Router serves no admin URL.

#### Shop owners

- The marketing, import and point-of-sale pages work as before.
- "Download … template" on the import page downloads the CSV template again (it showed an error page).
- An abandoned-cart step with a number that is already taken shows "A record with that value already exists." and keeps what you typed. It used to show the error page. A segment, campaign or step that cannot be saved because of a problem on the server shows "Could not create …" instead of the error page.
- An import that fails because of a problem on the server shows "Import failed." instead of the technical error. Validation messages are unchanged.

#### Custom code

- `app/routes/admin/_layout.jsx` (the React admin layout) is deleted, and so are the React route modules of these pages, `#/components/admin/marketing-{segment,campaign,sequence}-editor`, `#/components/admin/{breadcrumbs,command-palette,page-header}`, `#/components/ui/alert` and `#/hooks/use-command-palette`. The views are `app/ui/admin/{marketing,import,pos}-page.jsx`; the handlers are in `app/routes/admin/{marketing,import,pos}/`.
- The default export of `app/routes.js` (the React Router config) is empty. A shop that added admin pages there must move them to the Remix route map (`routes.admin.*`) with a controller registered in `app/routes/admin/_signed-in-layout.js`; React Router no longer serves `/admin/*`.
- An admin URL no page handles answers the plain 404 page from the Remix router.
- `REMIX_ADMIN_PAGES`, `isRemixAdminPage` and `matchesAdminPattern` (`#/components/admin/nav-config/remix-pages`) are removed; `isRemixAdminPath` and `adminLinkProps` in `#/ui/admin/remix-paths` remain.
- A failed action re-renders the page with `400` (React answered `200`).

## Phase 6: React Router, React and Vite removed

React Router, React and Vite leave bermooda. The Remix router serves every request; nothing is forwarded anymore.

### The React Router app is gone

#### Shop owners

- Pages, the API and the admin work as before.
- **`npm run build` only builds the stylesheet** (`build/styles/app.css`) after installing extension dependencies. There is no `build/client` or `build/server` anymore; the server runs from source.
- **`public/` is served by the server itself**, at the site root (`/favicon.svg`, `/assets/images/…`), with a one-hour cache. Deploy it with the rest of the checkout. The Dockerfile now copies `public/` into the image; rebuild your image.
- `npm run dev:server` no longer starts Vite. Edits to server modules restart the server, and the asset server recompiles browser modules on the next request, as for every Remix page since Phase 3.
- `/__manifest` (React Router's route discovery) is gone; like any other URL nothing handles, it gets the 404 page.

#### Custom code

- Deleted: `react-router.config.js`, `app/root.jsx`, `app/entry.server.jsx`, and the default export of `app/routes.js` (the React Router config). Add pages to the Remix route map (`routes`) with a controller (see `app/router.js`).
- `createAppRouter` (`#/router`) no longer takes `fallback` or `clientDir`; `publicDir` (default `public/`) sets the static folder.
- `authenticate(request)` (`#/libs/auth/admin/index.server`) is removed; use `adminAuthMiddleware` and read the admin with `context.get(adminAuthContext)`. A request without an admin session is redirected to `/admin/login` without the `X-Remix-Reload-Document` header.
- `#/ui/admin/remix-paths` (`adminLinkProps`, `isRemixAdminPath`) is removed: every admin URL is a Remix page, so links need no `data-rmx-document` (downloads still do). The admin shell no longer passes `documentPaths` to its islands, and command palette items have no `document` flag.
- `INDEXED_ROUTES` (`app/routes.js`, unused) is removed.

### Vite is gone

#### Shop owners

- `vite.config.js` is deleted, and `vite` and `@tailwindcss/vite` are no longer dependencies of the shop (Vitest still installs `vite` for the tests). The Tailwind CLI builds the stylesheet, as it has for Remix pages since Phase 3.
- `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` in `.env` does nothing anymore; the server accepts any `Host`. Remove it.

#### Theme and plugin authors

- Nothing changes. Extension dependencies still install into the extension's own `node_modules` (`npm run extensions:install-deps`), and the server loads them from there. The `ssr.noExternal` bundling workaround was already unused.

### Imports name their files

The shop's own code now runs on Node without import rewriting: every relative and `#/` import names its file, extension included, and `#/*` maps to `./app/*` through the `imports` field of `package.json`.

#### Shop owners

- Nothing to do unless you changed code under `app/` (outside `app/themes` and `app/plugins`).
- `scripts/node-loader/` stays, and `npm start` still loads it, but it only resolves imports of installed themes and plugins.

#### Theme and plugin authors

- Nothing changes: inside `app/themes/<slug>/` and `app/plugins/<slug>/`, `#/core/…` and relative imports may still leave out the extension or name a folder, and JSON imports need no attribute. Node resolves an extension's `#` imports against the extension's own `package.json`, so the shop resolves them for you.
- Naming the file (`#/core/storefront/sdk.js`, `./components/page.jsx`) works too, and is what the shop's code does now.

#### Custom code

- Imports in the shop's code must name the file: `#/core/cart/index.server.js`, not `#/core/cart/index.server`; `./folder/index.js`, not `./folder`. Node fails with `ERR_MODULE_NOT_FOUND` (or `ERR_UNSUPPORTED_DIR_IMPORT`) otherwise, and `npm run lint` reports `import/extensions`. To convert your files, replace each extensionless specifier with the file it resolves to.
- Vitest resolves `#/*` through `package.json` too; `vitest.config.js` has no alias anymore.
- The Node loader no longer rewrites `import.meta.env.{SSR,DEV,PROD}` (nothing in `app/` used them since Phase 4).

### React is gone

#### Shop owners

- `react`, `react-dom`, `react-router`, `@react-router/dev`, `@react-router/node`, `@headlessui/react`, `@heroicons/react`, `@dnd-kit/react`, `@dnd-kit/helpers`, `clsx`, `sonner`, `@types/react`, `@types/react-dom` and `@testing-library/{dom,react,jest-dom}` are no longer dependencies. Run `npm install` after updating. `react` may still appear in `node_modules`: better-auth and Prisma Studio pull it in for their own use.
- `jsconfig.json` is replaced by `tsconfig.json` (same paths and checks, plus `"jsxImportSource": "remix/component"` for all of `app/`). `app/ui/tsconfig.json` and `app/emails/tsconfig.json` are deleted. If your editor pointed at `jsconfig.json`, point it at `tsconfig.json`.
- `npm run visual:ui -- fidelity` is removed (it compared the UI kit with the React admin components); `check`, `capture` and `compare` stay.

#### Theme and plugin authors

- `npm run lint` reports `no-restricted-imports` for `react`, `react-dom`, `react-router`, `@react-router/*`, `@headlessui/react`, `@heroicons/react`, `@dnd-kit/*` and `sonner` in `app/`, including `app/themes/` and `app/plugins/` (an extension with its own `.oxlintrc.json` uses that instead). Contract 2 extensions use none of them. Icons come from `#/ui/public/icons/{outline-24,solid-24,solid-20}.js`.

#### Custom code

- Deleted: `app/components/` and `app/hooks/` (the last React components and hooks), `#/core/i18n/context` (`I18nContext`), and `useT`, `useLocale`, `useI18nValue` (`#/core/i18n`, `#/core`). Remix code reads the same values with `getT(handle)`, `getLocale(handle)` from `#/ui/app-context`.
- The admin nav config moved from `#/components/admin/nav-config` to `#/ui/admin/nav-config.js`.
- `handleError` (`#/libs/error/index.server.js`) returns `dataWithStatus({ error, success: false }, status)`, with the same `{ data, init: { status } }` shape as React Router's `data()` before. `isDataWithStatus(value)` recognizes it; nothing checks `type === 'DataWithResponseInit'` anymore.
- `npm run icons:generate` reads the SVG files of the `heroicons` package (a dev dependency) instead of rendering `@heroicons/react`. It collects icon names from kit imports and keeps every icon a module already exports. `node scripts/generate-icons.mjs --check` compares the committed modules without writing them.
- `fetchApp` (`#/test/helpers/router.js`) no longer sends unmatched admin URLs to a React Router stand-in (the router has had no fallback since 6.1).

## Phase 7: Tests on `node:test`

The tests run on Node's test runner (`node --test`) with `expect` from `remix/assert`; Vitest is gone. See [docs/testing.md](../testing.md).

### Shop owners

- `vitest`, `@vitest/coverage-v8` and `happy-dom` are no longer dependencies, and with them goes `vite`. Run `npm install` after updating.
- `npm run test` runs `node --test` through `scripts/test.mjs`: every `app/**/*.test.*` and `scripts/**/*.test.mjs` file, each in its own process. Paths narrow the run (`npm run test -- app/core/cart`), and other arguments go to `node --test` (`--test-name-pattern=…`, `--test-update-snapshots`). `npm run test:node` is removed; `npm run test:watch` uses `node --test --watch`.
- `npm run test:coverage` prints Node's coverage report for `app/core` and fails below 80 % lines, branches or functions. It no longer writes `coverage/`, and Node has no statements metric.
- `vitest.config.js` and `app/test-setup.js` are deleted. `app/test/global-setup.js` sets `NODE_ENV=test` (unless set) and the in-memory queue database for every test file.

### Theme and plugin authors

- Nothing changes in the extension contract. The shop's `npm run test` no longer runs test files inside installed themes and plugins (`app/themes/<slug>/`, `app/plugins/<slug>/`), which Vitest's globs reached; test an extension in its own repository. bermooda's compatibility test of `@bermooda/plugin-resend` (`app/core/plugins/plugin-resend.test.server.js`) moved with the rest.

### Custom code

- Tests of your own code that use Vitest (`vi`, `vi.mock`, global `describe`/`it`) need Vitest back, or a move to `node:test`. The helpers that replace Vitest's are in `#/test/helpers/mock.js` (`fn`, `mockModule`, `importFresh`, `spyOn`, `stubEnv`, `stubGlobal`, `makePrismaMock`) and `#/test/helpers/expect.js` (nested `match.objectContaining`, `match.any`, … for `remix/assert`). `#/test/helpers/mocks.js` (the Vitest Prisma and logger mocks) is removed: use the same functions from `mock.js`.
- `mockModule(specifier, exports)` must come before the import of the modules it affects; import those with `await import()`. An app module it replaces is not evaluated, and the exports it leaves out are `undefined`, as with a `vi.mock` factory; `{ actual: true }` keeps the real ones (`importOriginal`).

## Close-out

### Shop owners

- **Signed-in admin pages have their own rate limit.** Since Phase 5, each signed-in admin page counted toward the sign-in `auth` limit: 20 requests a minute per client IP and path. Staff sharing one IP, or repeated saves of one page, got a `429` JSON response. They now count toward a separate `admin` limit of 300 a minute per IP and path, the same budget as the admin API. Sign-in, password reset and the security page's form keep the `auth` limit.
- **The Docker image builds and starts again.** Since Phase 6, `docker build` stopped at `npm ci` (the lockfile has no `react`, which `prisma`'s Studio asks for as a peer), and an image built anyway crashed at startup, because `tsconfig.json`, which names the JSX runtime (`remix/component`), was not copied into it. The repository now has an `.npmrc` with `legacy-peer-deps=true`, the Dockerfile copies `.npmrc` and `tsconfig.json`, and the npm package includes `tsconfig.json`. If your shop has its own Dockerfile, copy `tsconfig.json` into the final image next to `server.js`, and run `npm ci --legacy-peer-deps` (or add the same `.npmrc`). Without `tsconfig.json`, `npm start` fails with `Cannot find package 'react'`.

- **Cross-site form posts are rejected.** The router now answers an unsafe browser request (POST, PUT, PATCH, DELETE) that another site sends with `403 Forbidden: cross-origin request`, before any route runs: a page elsewhere can no longer submit a form to your admin, cart, checkout or account pages with a signed-in visitor's cookies. Your own pages, API clients, webhooks and scripts are not affected; posts from `baseUrl` count as your own. If you serve the shop under several hostnames, set `baseUrl` to the one shoppers use. Rejections are logged as `Cross-origin request rejected`.

- **Dependency security updates; run `npx prisma migrate deploy`.** `better-auth` moves to 1.7 (a critical advisory: OAuth state usable as a magic link), `nodemailer` to 10 (address parser and SMTP fixes; it needs Node 20 or newer, which bermooda already requires), and `prisma` to 7.10 with a patched `effect` (an `overrides` entry in `package.json`), among other lockfile updates. better-auth 1.7 signs in with email and password only when the credential account's `accountId` is the user's id; the first admin (created on the admin sign-in page of a new shop, or by `bermooda install` through `POST /api/admin/v1/setup/admin`) and the seed stored the email there, so those users would get `Invalid email or password`. The migration `credential_account_id_is_user_id` repairs existing rows for staff and customers: run `npx prisma migrate deploy` before you start the new version. On PostgreSQL set up with `prisma db push` ([postgres.md](../postgres.md)), run the same SQL once: `npx prisma db execute --file prisma/migrations/20261209101052_credential_account_id_is_user_id/migration.sql`. If your shop's Dockerfile copies `package.json` and the lockfile, rebuild it; your `overrides` must keep the `effect` entry.

### Plugin authors

- A browser POST to a plugin's storefront route (`/apps/<slug>/*`) from another site gets `403` before the `action` runs. Server-to-server callbacks are not affected. If a provider sends the shopper back with a cross-site form POST, give it a GET return URL; webhooks belong at `/webhooks/:provider`, which skips the check.

### Custom code

- Code that creates credential accounts itself (`prisma.account` or `prisma.customerAccount` with `providerId: 'credential'`) must set `accountId` to the user's or customer's id, as better-auth does; any other value can no longer sign in. Sending mail through your own `nodemailer` import: version 10 ships its own types and ES module build; the API is unchanged.
- `crossOriginProtection()` (`app/router.js`) runs `remix/middleware/cop` for every request, after the error middleware. Tests that post through `fetchApp` without `Sec-Fetch-Site` or `Origin` headers pass it, like any non-browser client.
- `RATE_LIMITS` (`#/libs/rate-limit.server.js`) has an `admin` policy, and `adminAuthMiddleware` checks it instead of `auth`. Handlers behind it that need the stricter limit add `rateLimitMiddleware('auth')` themselves, as `/admin/security` does for its form.

## Drizzle replaces Prisma

The database layer moves from Prisma to [Drizzle ORM](https://orm.drizzle.team) 1.0. The schema is JavaScript in `app/libs/db/schema/`, and SQLite and Postgres each get their own migration history (`db/migrations/sqlite/`, `db/migrations/postgres/`). See [database.md](../database.md).

### Shop owners

- **Run `npm run db:migrate` before you start the new version**, and on every deploy (it replaces `npx prisma migrate deploy`). The first run takes over the database Prisma created: it records the new baseline as applied and keeps your data. A database with Prisma migration history must be on bermooda 0.13's last migration (`20261209101052_credential_account_id_is_user_id`); if it is not, the command stops and asks you to run `npx prisma migrate deploy` with 0.13 first. A Postgres database set up with `prisma db push` is taken as the 0.13 schema, and now has a migration history too: Postgres shops no longer need `db push` or hand-run SQL for data migrations.
- **The default SQLite file is `db/dev.db`** (it was `prisma/dev.db`). A shop whose `DATABASE_URL` names `file:./prisma/dev.db` keeps working; move the file and update `DATABASE_URL` when convenient. `.env.example` also moves the queue database to `db/queue.db`.
- **Removed scripts and dependencies:** `prisma`, `@prisma/client`, `@prisma/adapter-*`, `prisma.config.js` and the `prisma:*` scripts are gone, and the `@prisma/config` override with them. `npm run setup` runs `db:migrate`. The seed moved to `db/seed.js` (`npm run seed`). Run `npm install` after updating.
- **Docker:** the image no longer generates a Prisma client. It copies `db/` (migrations) and `scripts/db-migrate.mjs`: run `npm run db:migrate` in the container before `npm start`, as you ran `prisma migrate deploy` before. If your shop has its own Dockerfile, drop `prisma generate` and copy `db/` instead of `prisma/`.
- **`.npmrc` no longer sets `legacy-peer-deps`.** It was only needed while peer dependencies conflicted (Prisma Studio's `react`, then `oxc-parser`); with `oxc-parser` 0.161 and an `overrides` entry in `package.json` that gives `drizzle-kit`'s optional `oxc-parser` peer (`^0.157`) the shop's own version, `npm install` and `npm ci` resolve without it. Keep that entry if you merge `package.json`. `.npmrc` now sets `allow-remote=root`: npm 12 refuses dependencies given as a tarball URL by default, and the dev dependency `@bermooda/plugin-resend` is one. The Dockerfile copies `.npmrc` again.

- **Admin order and product searches ignore case on PostgreSQL**, as they already did on SQLite: the order search (`/admin/orders?q=`, order number and email) and the product search by slug. Other admin and storefront searches already ignored case.
- **REST API errors from the database** have new codes and plain messages. A duplicate value (`POST /api/admin/v1/discounts` with a code that exists, say) answers `{ "error": "A record with that value already exists.", "code": "DB_UNIQUE_VIOLATION" }` instead of Prisma's message with `"code": "P2002"`, and a missing record `"code": "DB_RECORD_NOT_FOUND"` (with a message such as `Discount not found`) instead of `P2025`; the HTTP statuses are unchanged. Responses no longer carry SQL or Prisma's query dumps. A body field that is not a column is now ignored, where Prisma rejected the request.

### Plugin authors

- `ctx.db` is now the Drizzle database (`ctx.db.query.<table>.findMany({ where, with })`), not a Prisma client. It stays a deprecated escape hatch: prefer domain APIs in `app/core/*` and `ctx.plugin` storage. Oxlint blocks importing `#/libs/db` and `drizzle-orm` in plugins.

### Custom code

- `#/libs/prisma.server.js` is gone. Import `db` from `#/libs/db/index.server.js` and the tables from `#/libs/db/schema/index.server.js`. Prisma's `include` is `with`, `select` is `columns`, `take`/`skip` are `limit`/`offset`; writes use `db.insert`, `db.update` and `db.delete`. Helpers in `#/libs/db/` cover Prisma-style patterns: `updateById`, `oneRow` (throws `DB_RECORD_NOT_FOUND` like Prisma's `P2025`), `isUniqueViolation` (`P2002`), `countWhere`, `whereOf`.
- Schema changes: edit `app/libs/db/schema/tables.server.js` (and `relations.server.js`), run `npm run db:generate -- --name <name>` for both dialects, then `npm run db:migrate`.
- Tests run against a real database per test file (`resetDatabase()` from `#/test/helpers/db.js`, row helpers in `#/test/helpers/rows.js`). `makePrismaMock` is removed from `#/test/helpers/mock.js`.

## Remix 3.4 and `@remix-run/ui` 0.15

`remix` is 3.4.0 and `@remix-run/ui` 0.15.0. Run `npm install` after updating.

### Shop owners

- **`npm start` shuts down gracefully.** On `SIGTERM` or `SIGINT` the server stops taking connections, closes idle keep-alive connections at once and lets requests in flight finish, for at most 10 seconds; a second signal cuts them right away. It uses `serve()` from `remix/node-fetch-server`. `PORT` and `HOST` work as before.

### Theme and plugin authors

These matter to code that uses the admin UI kit (`#/ui/public/*`) or `@remix-run/ui` directly.

- **Popups are no longer native popovers.** `@remix-run/ui` 0.15 renders menus, popovers, comboboxes and selects as ordinary `position: fixed` elements and stacks them itself (`z-index: var(--rmx-layer-base) + order`). Each `menu.popover()`, `popover.surface()`, `combobox.popover()` and `select.popover()` must sit in its new `menu.PopoverContext`, `popover.SurfaceContext`, `combobox.PopoverContext` or `select.PopoverContext` (it throws otherwise); wrap that in the matching `*.Portal` to render it at the end of `<body>`. `:popover-open` no longer matches: style or find open popups with `[data-open]` or `[data-state="open"]`. The kit's `MenuItems`, `PopoverPanel` and `Combobox` portal their popups, so drop `z-*` and `m-0` classes you added for the native popover. `app/styles/app.css` sets `--rmx-layer-base: 50`, above the admin's own layers.
- **`Dialog` (`#/ui/public/dialog.jsx`) is built on `@remix-run/ui/dialog`**, not the native `<dialog>`, so menus and comboboxes inside it open above it. The panel is the dialog surface, `position: fixed`, portaled to `<body>`. `className` and `containerClassName` are gone: place the panel with `panelClassName` (the default centers it with `inset-0 m-auto`). The transition classes change from `data-closed:` to `starting:` (enter) and `data-[state=closed]:` (leave). A new `label` prop names a dialog that has no title. Tests and scripts find an open dialog with `[role="dialog"][data-open]`, not `dialog[open]`.
- **`css()` mixins** accept bare element selectors (`h2: { … }`), and each style gets its own cascade sublayer, so a nested selector in a parent's style cannot override a property the child's own style sets: put the state selector in the child's style. `remix/component` also exports `Portal`.

## Request body limits

### Shop owners

- **Request bodies are capped.** A form post, JSON request or webhook may carry up to 1 MiB; the routes that take files up to 20 MiB: product images and the SEO image in the admin, the CSV import (`/admin/import`), posts to plugin admin pages, and the admin API's `POST /api/admin/v1/media` and `POST /api/admin/v1/imports`. A larger request gets `413 Content Too Large` and is logged as `Request body too large`. Before, there was no cap: Node read whole bodies of any size into memory, including anonymous posts to the cart, checkout and account pages. Images and CSV files over 20 MiB must be made smaller or split. For now the product page shows no message when it rejects an image over 20 MiB.
- A reverse proxy in front of the shop may have its own, smaller limit: nginx's `client_max_body_size` is 1 MiB unless you set it. Set it to at least `20m` for uploads.

### Plugin authors

- Posts to a plugin's storefront routes (`/apps/<slug>/*`) and webhooks may be up to 1 MiB, posts to its admin pages (`/admin/plugins/<id>/*`) up to 20 MiB. Reading a larger body fails with `BodyTooLargeError`, and the shopper or admin gets `413` whatever the `action` returns.

### Custom code

- `requestBodyLimit()` (`app/router.js`) runs `bodyLimit` from `#/libs/body-limit.server.js` for every request, after the cross-origin check. A new route that takes uploads goes in `UPLOAD_ROUTES` there; `MAX_BODY_SIZE` and `MAX_UPLOAD_SIZE` are exported.
- Handlers get a copy of the request in `context.request` (same URL, headers and signal; `getSocketAddress` still knows the client address), not the one server.js created. Code that keys a `WeakMap` by the request server.js created, or tests that check a mock was called with the very `Request` they sent through `fetchApp`, compare the URL or headers instead.

## Security response headers

### Shop owners

- **Every response now carries `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`**: pages, `/_assets`, files in `public/`, the APIs, redirects and error pages. Browsers load scripts and stylesheets only when their `Content-Type` says they are one, and a site a shopper follows a link to sees your origin, not the page's path and query (most browsers' default already).
- **The admin cannot be framed.** Responses under `/admin` get `X-Frame-Options: DENY`, and admin pages `Content-Security-Policy: frame-ancestors 'none'`: no site, your own included, can show the admin in an `<iframe>` (clickjacking). Storefront pages can still be framed.
- **HSTS for HTTPS shops.** When `baseUrl` in `bermooda.config.js` is `https://`, or a request reaches the app over TLS, responses carry `Strict-Transport-Security: max-age=31536000`: for a year, browsers that visited the shop use HTTPS for its host, even for links that say `http://`. Subdomains are not included. Serve the shop over HTTPS only before you upgrade, or set `baseUrl` to `http://` if it must stay reachable over plain HTTP. In development (`http://localhost`) nothing changes.
- A header the app sends is not replaced. If your reverse proxy adds the same headers (nginx `add_header`, a CDN's security headers), browsers see them twice: remove the proxy's copy, or keep it if it is stricter.

### Plugin and theme authors

- A response a route returns keeps the values it sets for these headers; the router only adds the ones it lacks. A plugin admin page that sets its own `Content-Security-Policy` gets `frame-ancestors 'none'` as a second policy next to it.

### Custom code

- `securityHeaders()` and `adminFrameProtection()` (`app/router.js`) run for every request, right after the access log. `SECURITY_HEADERS` and `STRICT_TRANSPORT_SECURITY` are exported; `responseHeaders(getHeaders)` (`#/libs/security-headers.server.js`) is the generic middleware.

## Content Security Policy (report-only)

### Shop owners

- **Pages carry a Content Security Policy, reported but not enforced yet.** Every HTML response has a `Content-Security-Policy-Report-Only` header: scripts may run only with a per-request nonce the page stamps on its own scripts (and the scripts those load, such as Stripe.js); styles, fonts, frames and connections may come from the shop, Google Fonts and Stripe; images and media from any `https:` host. Nothing is blocked. Browsers report what the policy would block to `POST /csp-reports`, and the shop logs each report as `Content Security Policy violation` (warn), with URLs cut to their path: watch for them after you install a theme, a plugin or a script snippet. A later release enforces the policy.
- **Account, cart, checkout and order pages cannot be framed** (`X-Frame-Options: DENY` and an enforced `frame-ancestors 'none'`, as the admin since the previous release): `/account` and below, `/cart`, `/checkout`, `/thank-you/*`. Catalog, content and plugin pages can still be shown in another site's `<iframe>`.
- **Pages are `Cache-Control: private`.** A page's nonce must not reach another visitor, so CDNs and proxies may no longer cache HTML pages (browsers still may). If your CDN caches HTML on purpose, it now gets `private` and stops; `/_assets`, images and files in `public/` are unchanged.
- `POST /csp-reports` skips the cross-origin check (it only logs) and takes 30 reports a minute per client (`429` above). If a proxy or WAF in front of the shop blocks unknown POSTs, let it through.

### Theme and plugin authors

- **Inline scripts need the nonce.** Read it with `getNonce(handle)` from `#/core/storefront/sdk` (it works in storefront pages, slot blocks and plugin admin pages) and set it on every inline `<script>`, every `<script src>` your components render, and every inline `<style>`: `<script nonce={getNonce(handle)} innerHTML={…} />`. Without it the script is reported now and blocked once the policy is enforced. JSON-LD and other JSON `<script>` blocks need nothing.
- Islands (`clientEntry`), `css()` mixins, style attributes (`style={{ … }}`), stylesheets from `/_assets` and Google Fonts, `https:` images and Stripe.js loaded from an island need no change. Inline event handler attributes (`onclick="…"`), `javascript:` URLs and `eval` are reported: move them into an island. A third-party script (analytics, chat, reviews) loads when a nonce'd script or an island inserts it (`'strict-dynamic'`); its own requests and frames go to hosts the policy does not list yet and are reported. Note them for the enforcing release.
- HTML that merchants enter (product descriptions, CMS pages) is held to the same policy: a `<script>` or `<style>` in it is reported.
- A page that sets its own `Content-Security-Policy` keeps it as a separate policy; browsers apply both.

### Custom code

- `contentSecurityPolicy()` (`app/router.js`) replaces `adminFrameProtection()`. It runs Remix's `csp()` for every request with `reportOnlyPolicy(nonce)` and `reportingEndpoints: { csp: CSP_REPORT_PATH }`, enforces `frame-ancestors 'none'` under `UNFRAMEABLE_PATHS` (except on the HTML the Remix runtime fetches for a client navigation, `X-Remix-Frame: true`, so it finds the nonce in the report-only header), and makes HTML responses private with `withPrivateCaching` (`#/libs/content-security-policy.server.js`). `securityHeaders()` sends `X-Frame-Options: DENY` under `UNFRAMEABLE_PATHS` too.
- The nonce is in the page's `AppContext` (`getRequestAppContext(context).nonce`, `getNonce(handle)` in `#/ui/app-context.jsx`); `Document` stamps it on its scripts and module preloads, `render()` on the import map. Code that renders HTML itself passes `getCspNonce(context)` from `remix/middleware/csp` to `renderToString` (`{ nonce }`), as `renderErrorPage` does.
- `routes.cspReports` (`POST /csp-reports`, `app/routes/csp-reports.js`) reads both report formats (`parseCspReports`); its rate limit is `RATE_LIMITS['csp-reports']`.

## Default theme install on npm 11 and 12

### Shop owners

- **`npm run setup` and `npm run extensions:install` install the default theme on npm 11 and 12 again.** npm 11 stopped with `EALLOWREMOTE`, and on npm 12 the script found no compatible theme version. If one of them failed, run `npm run extensions:install` once more after updating.

## Payment webhooks

### Shop owners

- **PayPal needs `PAYPAL_WEBHOOK_ID`.** The shop now checks with PayPal that a webhook really comes from it, and rejects webhooks it cannot check. In the PayPal developer dashboard, create a webhook for `<baseUrl>/webhooks/paypal` with the events `CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DECLINED` and `PAYMENT.CAPTURE.DENIED`, and set its id. Without `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` and `PAYPAL_WEBHOOK_ID`, production no longer offers PayPal at checkout.
- **PayPal payments are now captured.** Before, an order was confirmed when the shopper approved the payment, but the money was never collected. Compare the PayPal orders you confirmed so far with your PayPal account. `PAYPAL_API_BASE` still defaults to the sandbox: set `https://api-m.paypal.com` for a live shop.
- **Klarna is not offered in production.** The built-in provider is a stub that takes no payment.
- **Stripe: add two webhook events** if you accept delayed payment methods (bank debits, vouchers): `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`. An order paid with one is confirmed when the money arrives, not when the checkout is completed. Stripe webhooks are rejected while `STRIPE_WEBHOOK_SECRET` is empty.
- **An order is confirmed only when the paid amount and currency match its total.** A payment that does not match, or that arrives for a cancelled order, is logged and alerted, and its id is stored on the order so you can refund it. A late "payment failed" event no longer cancels a paid order.
- **Refunds reach Stripe and PayPal** for hosted checkouts too: the payment id is stored on the order when the payment arrives. Orders paid before this release don't have it; refund those in the provider's dashboard.

### Plugin authors

- Payment providers can return `currency` and `paymentIntentId` next to `amount` from `handleWebhookEvent` ([docs/plugins.md](../plugins.md)). Without `currency` the amount is not compared, as before.
- `payment.succeeded` from Stripe has `amount` in stored cents for every currency (JPY and other zero-decimal currencies carried Stripe's minor units) and now has `currency` and `paymentIntentId`.

### Custom code

- `POST /webhooks/:provider` answers `500` when processing fails (it was `400` with the error's message) and `409` while another delivery of the same event is running. A failed event is processed again when the provider retries; before, the retry was skipped as a duplicate.
- `WebhookEvent.processedAt` is set after the event was handled, not when it arrived.

## Checkout and order privacy

### Shop owners

- **Order confirmation pages are private.** `/thank-you/<order number>` opens for the browser that placed the order (for 30 days), for the link the payment page returns to, and for the signed-in customer the order belongs to. Anyone else gets the 404 page. Confirmation pages of orders placed before the upgrade open only for their signed-in customer. Order emails are unaffected: they link to the account.
- The keys in those links are signed with `BETTER_AUTH_SECRET`; changing it ends the ones already handed out.
- **Shoppers cannot mark their own order tax exempt.** The checkout form and the public API ignore `taxExempt`. A VAT ID still works as before, and so does an exemption your own code sets on the checkout session.
- **Store credit and loyalty points need a signed-in customer** at checkout, also when the checkout session names one.

### API clients

- **`customerId` in `POST /api/v1/cart` and `POST /api/v1/checkout` needs proof**: that customer's session cookie, or an API key with the `orders:write` (or `admin`) scope, sent from your server. Otherwise the answer is `403` `CUSTOMER_NOT_AUTHORIZED`. Guest carts and checkouts need no change.
- `POST /api/v1/checkout/:id/update` reads only the `id` of `shippingOptionJson` and stores the shop's own quote; it needs a shipping address and answers `422` `SHIPPING_OPTION_UNAVAILABLE` for an option the shop does not offer. `storeCreditCents` and `loyaltyPointsCents` above `0` need the same proof as `customerId`. Address fields that are not JSON objects answer `422` `INVALID_FIELD`.

### Theme and plugin authors

- A `taxExempt` field in a theme's checkout form no longer does anything: ask for a VAT ID (`vatId`), or let a plugin decide on the server with `updateCheckoutSession(id, { taxExempt: true })`.
- `actionData.paymentElement` has a new `thankYouPath`. Use it as the return URL of an inline payment form. `/thank-you/<orderNumber>` keeps working in the browser that placed the order.
- Payment providers get a `successUrl` with a query string. Add parameters with `new URL(successUrl).searchParams`; appending `?…` breaks the key.

## Orders and balances under load

### Shop owners

- **Requests that run at the same time can no longer oversell stock or overspend a balance.** Stock, gift cards, store credit, loyalty points and discount usage limits are now checked and changed in one step. The shopper who comes second sees what ran out, instead of a general payment error.
- **A checkout places one order.** Submitting it again (a double click, a second tab) continues with the order it placed. Submitting an empty cart no longer creates an empty order.
- **Order and quote numbers end in four random characters**, `ORD-1766912345678-K7QX` instead of `ORD-1766912345678`, since two orders placed in the same millisecond could not both be saved. Existing numbers stay as they are. Check tools that expect only digits after the prefix.
- Run `npm run db:migrate`: it adds the `Order.checkoutSessionId` column. Existing orders keep it empty.

### API clients

- `POST /api/v1/checkout/:id/update` answers `409` with `code: "CHECKOUT_SESSION_COMPLETED"` for a checkout that has placed its order. It used to reopen it.

### Plugin authors

- `placeOrder` returns the existing order for a completed checkout (it threw `CHECKOUT_SESSION_NOT_AT_REVIEW`), without running `before.order.place` or sending `order.created` again. New errors: `CART_EMPTY`, `CHECKOUT_CHANGED` (the cart kept changing while the order was placed) and `DISCOUNT_MAX_USES_REACHED`.

### Custom code

- Lock rows with `lockRows(tx, Table, ids)` (`#/libs/db/lock/index.server.js`) before a read-check-write step ([database.md](../database.md#querying)).
- On SQLite, transactions and writes of one process take turns, where they used to fail with `SQLITE_BUSY`. Inside `db.transaction`, use only `tx`: a write through `db` there still fails.

## Refunds and cancellations

### Shop owners

- **Refunds are limited to what was charged, less earlier refunds,** and need a paid order. A refund that the payment provider refuses shows as `failed`. When the provider's answer is lost it shows as `unconfirmed`, and its amount stays reserved: look for it at the provider, and if it is not there, enter the same amount and reason again.
- **A partial refund no longer puts items back in stock.** Every refund used to restock the whole order. Now the refund that completes the payment restocks what has not shipped, once, and makes the order _Refunded_. To restock part of an order, use a return.
- **"Cancel order" now cancels.** It only changed the status. It now puts unshipped items back in stock, returns the gift card, store credit and loyalty points used, and sends the `order.cancelled` webhook. Orders with the status _confirmed_ can be cancelled and marked fulfilled too.
- **Cancelling does not refund the payment.** Issue a refund on the order page, before or after you cancel.
- Items that shipped are not restocked by a cancellation or refund: they are when their return is received. A cancelled or refunded order can't be reopened or shipped. An order you marked fulfilled counts as shipped in full.
- An order partly paid with a gift card, store credit or points stays open after its payment is refunded in full. Cancel it to return those.
- Reports now count refunds made after the upgrade. Refunds were stored as `pending`, which the reports leave out; older ones stay so.
- Orders cancelled before the upgrade are not changed: their stock and balances may need a correction by hand.

### API clients

- `POST /api/admin/v1/orders/:id/refunds` checks the amount and answers with new error codes ([api.md](../api.md)). `PATCH /api/admin/v1/orders/:id` with `cancelled` cancels as above, and a cancelled or refunded order can't get another status, except `cancelled` to `refunded`.
- `refundAmountCents` of a return must be a positive integer. By default a return refunds its line totals, or what is left of the payment when that is less.

### Plugin authors

- **`createRefund` of a payment provider gets an `idempotencyKey`.** Pass it on to the gateway. Throw an error with a 4xx `status` (or `statusCode`) when the gateway refuses; after any other error the refund is `unconfirmed`, since it may have been made ([plugins.md](../plugins.md)).
- `payment.refunded` is sent once the provider accepted the refund. `order.cancelled` and `before.order.cancel` now run for every cancellation, the admin page and the API included. The admin order page shows the reason of a `deny()`.

### Custom code

- `updateOrderStatus(id, 'cancelled')` calls `cancelOrder`, which does nothing when the order is cancelled already. `createRefund(…, { restoreInventory })` applies to a full refund only.
- `OrderLine.returnedQuantity` also counts units that a cancellation or full refund put back in stock.
- Code that changes an order's stock, money or shipping takes `lockOrder(tx, orderId)` (`#/core/orders/lock.server.js`) first.

## Staff permissions on admin pages

### Shop owners

- **Staff can no longer do everything an admin can.** The staff role always had a list of permissions, but only inviting users and changing roles checked it. Now every admin page does. Staff keep their daily work: products, inventory, orders, returns, customers, discounts, content, marketing, reports. They can **no longer**:
  - open Settings or the API page (API keys, webhooks);
  - change customer groups, price lists, gift cards, themes or plugins, or submit forms on a plugin's admin pages (they can still view all of these);
  - schedule, run or delete scheduled exports (CSV downloads still work);
  - issue store credit or erase a customer.
- Pages staff cannot open are gone from their sidebar and command palette; the URL answers with a "no access" page (`403`). Admins notice no change.
- **Before you upgrade, check who needs what.** Make someone who runs the shop's settings an admin (Settings → Admin users), or give the staff role single permissions ([how](../auth.md#staff-permissions)). The upgrade does not change the permissions your shop has stored.
- **Look through Settings → Admin users.** The admin's sign-in service also accepted sign-ups, which created staff accounts nobody had invited. It no longer does: admin users only come from an invitation. Existing accounts keep working, so if you do not know one, delete its row from the `User` table.
- **Review API keys** that someone other than an admin may have created (API → Keys), and revoke the ones you do not know.
- The last admin can no longer be made staff.

### Plugin authors

- A `POST` to `/admin/plugins/<slug>/*` needs `plugins:write`, which staff do not have by default. Opening the pages needs `plugins:read`, which they have.

### Custom code

- A page you added to `app/routes/admin/_signed-in-layout.js` needs an entry in `ADMIN_ACCESS` (`app/ui/admin/access.js`). Without one it answers `403` to everyone, and `npm run test` fails.
- `renderAdminPage` needs `adminMiddleware` in front, which now also loads the user's permissions. Tests that fake the admin session must give the user a `role`.
- `updateAdminUserRole` and `PATCH /api/admin/v1/admin-users/:id` refuse to demote the last admin (`409`, code `LAST_ADMIN`).

## Outbound webhook deliveries

Run `npm run db:migrate`: `WebhookDelivery` gets a `nextRetryAt` column and two indexes.

### Shop owners

- **Webhooks only go to public addresses.** A webhook endpoint on `localhost`, a private network or another reserved range is refused when you save it, and an existing one stops receiving deliveries (its delivery history names the reason). To keep it, list its host in the environment: `WEBHOOK_ALLOWED_PRIVATE_HOSTS=erp.internal,10.0.0.5`. If the shop reaches the internet through an egress proxy (`NODE_USE_ENV_PROXY`), list the receiving hosts as well.
- **Redirects are not followed.** An endpoint that answers `3xx` counts as failed: enter the final URL.
- **Retries survive restarts.** They were kept in memory and lost when the shop stopped. There are now five retries, as documented (it was four). Deliveries stuck in `pending` from before the upgrade are not sent any more.
- Pausing a webhook also stops the retries that were waiting.
- Deliveries older than 30 days are deleted, the first time when the shop starts after the upgrade.

### API clients and receivers

- `/api/admin/v1/webhook-subscriptions` responses no longer contain the `secret`. Deliveries have a new `nextRetryAt`.
- Requests carry two more headers, `X-Bermooda-Timestamp` and `X-Bermooda-Signature-V2`, which let a receiver refuse replayed requests ([docs/api.md](../api.md#signature-verification)). `X-Bermooda-Signature` is unchanged.

### Custom code

- `postToPublicUrl` and `parseOutboundUrl` (`#/libs/outbound/index.server.js`) apply the same address check to other requests whose URL a merchant enters.

## Scheduled jobs, data retention and shutdown

### Shop owners

- **Run `npm run db:migrate`.** It adds the `JobSchedule` table and `ScheduledExport.nextRunAt`.
- **Scheduled exports now run.** Before, an export under **Admin → Reports** only ran with "Run now", whatever its schedule. Active ones run once shortly after the upgrade and then on their schedule, and **their recipient gets an email** with a download link after every run, "Run now" included. Delete the exports you no longer want before you upgrade.
- **Old data is deleted once a day**, the first time right after the upgrade: carts nobody has touched for 30 days, checkouts abandoned a year ago, expired sessions and verification codes, the stored body of payment webhooks and the CSV files of exports after 90 days. Orders, customers and the audit log are not touched. [background-jobs.md](../background-jobs.md#what-is-deleted-and-when) has the full list. Back up first if you use any of these.
- **Shutdown waits for background jobs**, up to 30 seconds. Let your platform wait as long before it kills the process (`docker stop` waits 10 seconds unless told otherwise). Requests in flight are no longer cut off by the queue on `SIGTERM`.
- Expect new alerts: a failing event handler, plugins' included, was only logged before.

### Plugin authors

- A post-hook handler may take up to 30 seconds. The event job now waits for the promise it returns, so return or `await` all of its work, and put longer work in a queue job.

### Custom code

- `startAbandonedCartSequenceScheduler` and `ABANDONED_CART_SEQUENCE_INTERVAL_MS` (`#/core/bootstrap/index.server.js`) are gone. Recurring work is an entry in `app/core/scheduler/jobs.server.js`. `server.js` starts the scheduler: a customized `server.js` needs the `createScheduler(scheduledJobs)` lines and the new shutdown.
- `#/libs/queue.server.js` no longer handles `SIGTERM` or exits the process. A script of yours that uses the queue calls `closeQueue()` itself.
- `dispatchHandlers()` returns a promise that resolves when the handlers are done; it does not reject.
- `expireCarts()` keeps carts that changed in the last 30 days, and deletes the ones whose checkouts were abandoned over a year ago.
- `POST /api/admin/v1/scheduled-exports` rejects a `recipientEmail` that is not an email address.

## Search and listing results

### Shop owners

- **Sorting by price orders the whole listing.** Category, collection and search pages and `GET /api/v1/search` sorted only the products of the page they showed, so page 2 could hold cheaper products than page 1. They now sort every match by the price the listing shows: the first variant's, with the sales channel's price override. Products without a price in the shopper's currency come last. Page 1 of a price-sorted listing will show other products than before.
- **The price filter and its range use channel price overrides.** They still match a product when any of its variants is in the range.
- The category filter on listings shows category titles. It showed ids.
- Products with the same position and creation time keep one order, so none is repeated or skipped between pages. Variants with the same position are ordered oldest first; the first gives the listing its price.
- `?page=` and `?priceMin=`/`?priceMax=` values that are not usable numbers no longer answer an error page.
- Listings are faster and use less memory on large catalogs. No migration is needed.

### Plugin and theme authors

- The search provider interface and the shape of `products`, `total` and `facets` are unchanged. Facets with the same count are now ordered by name.
- Only the built-in database provider changed. A search provider of your own should sort all matches by the price of `variants[0]`, before it cuts the page.

## Customer data export, erasure and CSV files

### Shop owners

- **Erasing a customer covers everything the shop stores about them.** Before, their reviews, wishlists, stock alerts, checkouts, group and company memberships, guest orders, pending password resets, sent marketing emails, and their details in the audit log, webhook deliveries, payment events and stored CSV exports stayed. Reviews are now deleted, so a product's rating can change. [customer-data.md](../customer-data.md) lists what is deleted, anonymised and kept, and what to do before you erase: ship open orders and end subscriptions first.
- **Customers you erased before this version** still have some of that data. Call `POST /api/admin/v1/customers/:id/erase` once more for each: it clears what is linked to the customer and answers `409` from then on. Records linked only by their old email (guest orders, for example) can no longer be found this way.
- **The data export has more in it** (returns, checkouts, reviews, store credit, gift cards, subscriptions, sessions and more) and no longer contains cart tokens. Guest orders with the customer's email are in it when the customer verified that email.
- **Text in CSV exports that a spreadsheet would run as a formula starts with an apostrophe**: a name `=1+1` is exported as `'=1+1`. Numbers and phone numbers (`-5`, `+1 555 123-4567`) are unchanged, and the shop's import takes the apostrophe off again. Tools that read the files should do the same. Files of scheduled exports made before the upgrade are not changed: run the export again.
- **CSV imports read line breaks inside quotes**, files that start with a byte order mark, and a quote inside a cell (`5" pot`). A file with a quote that is never closed is refused as a whole (`INVALID_CSV`, `400` in the API) instead of being read wrongly. Rows of an erased customer are refused, so an old export does not bring their data back.

### Plugin authors

- The erasure does not touch `ctx.plugin` data or a plugin's own services. If your plugin stores customer data, tell merchants how to remove it.

### Custom code

- `exportCustomerData()` returns more keys; each cart lacks `token`, and `orders[].createdAt` and `updatedAt` are `Date`s (the same text once serialized).
- The erased email holds the whole customer id (`erased-<id>@anonymized.invalid`), not its first eight characters.
- A table or column you add for customer data needs a decision in `app/core/gdpr/erase.test.server.js`; that test names the ones that lack it.

## Media uploads are checked and storage requests signed

### Shop owners

- **Check your `STORAGE_*` settings before you upgrade.** Requests to the storage are now signed (AWS Signature V4); before, the keys were read but never sent, so uploads only worked with a bucket anyone could write to. `STORAGE_ACCESS_KEY` and `STORAGE_SECRET_KEY` must be real keys that may put and delete objects, and `STORAGE_REGION` the bucket's region (on AWS; Cloudflare R2 takes `auto`). Placeholder keys that an open bucket let pass are refused now. Then **turn off anonymous writes** on the bucket; it only has to be readable. An endpoint that redirects (`http://` to `https://`) is no longer followed: set the final URL.
- **Uploads take JPEG, PNG, WebP, GIF and AVIF images only**, by the file's content. SVG, HEIC, PDF, video and other files are refused, as are damaged images and those over 64 megapixels. Export SVG logos as PNG or WebP. Media you already have, of any type, stays as it is and keeps working.
- **Photos lose their private metadata.** The GPS position, camera and author data of an uploaded photo used to stay in the public original. New uploads are stored without them, upright and in sRGB. Photos uploaded before still have theirs: upload them again if that matters.
- The SEO settings now say why a social sharing image could not be uploaded.

### API clients

- `POST /api/admin/v1/media` answers `415 UNSUPPORTED_FILE_TYPE`, `422 INVALID_IMAGE` or `422 IMAGE_TOO_LARGE` for a file it does not take, `400 STORAGE_NOT_CONFIGURED` without storage settings and `502 STORAGE_FAILED` when the storage fails (both were `422` without a code). `media.mimeType` is the detected type, not the one sent.

### Plugin authors and custom code

- `uploadMedia` and `uploadAndCreateMedia` (`#/core/storage/index.server.js`) take images only and throw errors with the codes above. If storing a responsive variant fails, the whole upload fails and leaves nothing behind. Store other files with `putObject`, after checking them; it now stores HTML, SVG and XML with `Content-Disposition: attachment` and encodes special characters of the key in the request URL.
- `deleteMedia` throws `MEDIA_IN_USE` while a product or the social sharing image uses the media; it used to delete it and its product links.

## Accessibility of the admin and UI kit

### Shop owners

- **The admin's teal, amber and red are darker in the light theme** (and red is lighter in the dark theme), so buttons, links and status badges are readable at the WCAG AA contrast of 4.5:1. The logo and layouts are unchanged.
- Every admin page has a title in the browser tab, a "Skip to content" link as its first tab stop, and moves focus to the error after a failed save. Tab bars work with the arrow keys. With "reduce motion" on in the operating system, pages change without transitions.
- Emails in German or French say so in their `lang` attribute.

### Theme and plugin authors

- **Token values changed:** `--color-accent`, `--color-accent-hover`, `--color-success`, `--color-warn` and `--color-danger` in the light theme, `--color-danger` in the dark theme. Themes and plugins that use the utilities (`bg-accent`, `text-danger`, …) follow; one that needs the old teal sets its own color (`oklch(0.665 0.107 205)`).
- `prefers-reduced-motion: reduce` turns off CSS transitions and smooth scrolling everywhere, storefront included. Keyframe animations keep running: guard decorative ones with `motion-safe:`.
- After a client navigation the browser entry focuses the first `aria-invalid="true"` field or `role="alert"` element in `<main>` (after a form submission), or announces the `role="status"` message or the page title in the new `#page-announcer` element at the end of `<body>`.
- `Field` with `htmlFor` sets `aria-describedby` and `aria-invalid` on the `Input`, `Textarea` or `Select` with that id, and gives its messages the ids `<htmlFor>-error` and `<htmlFor>-hint`. Without `htmlFor` it renders a named `role="group"` instead of a `<label>` that labels nothing.
- Table rows with `data-href` are followed on click without `role="link"`. Rows with the role still answer Enter and Space, but the role takes them out of the table for screen readers: put a link in the row instead.
- A plugin page without a `title` is now titled after its sidebar section.
- `EmailLayout` takes the `locale` of its texts (default `en`).

### Custom code

- `renderAdminPage` takes `heading`, the name of a page inside a section. `PanelTabs` and `LocaleTabs` need a `label`; spread `tabPanelProps(name, active)` and `localePanelProps(locale)` on their panels.
- Admin list rows no longer match `tr[role="link"]`: select them with `tr[data-href]`.

## Settings are checked at startup

### Shop owners

- **The server checks its settings when it starts in production** (`npm start`, the Docker image) and logs every problem at once, by name and without the value: missing settings, values left from `.env.example`, malformed ones. Most are warnings. [configuration.md](../configuration.md) describes every setting.
- **These now stop a start that went through before.** Check them before you upgrade:
  - `BETTER_AUTH_SECRET` is still `your-secret-key` from `.env.example`, or only spaces. The value is public, and it signs login cookies and encrypts plugin passwords. Set a random one (`openssl rand -hex 32`). Everyone is signed out, and you enter the passwords in the plugin settings again. Shops the CLI installed have a random one.
  - `SETUP_TOKEN` is still `your-setup-token`. Set a random value or remove it.
  - `DATABASE_URL` keeps the database in memory, or `DATABASE_PROVIDER=postgresql` is set next to a SQLite URL. Such a server started, but answered every page with an error.
- A missing `BETTER_AUTH_SECRET`, `DATABASE_URL`, `STRIPE_SECRET_KEY` or `baseUrl`, an unusable `DATABASE_URL` or `baseUrl`, and a `QUEUE_DATABASE_PATH` in a folder that does not exist already ended the process. They now say so in plain words, together.
- **Stripe events are refused while `STRIPE_WEBHOOK_SECRET` is empty or still `your-webhook-secret`.** Both let events through that Stripe did not send. If you take Stripe payments, set the signing secret of your webhook endpoint.
- An unknown `LOG_LEVEL` no longer ends the process: the default level is used, with a warning.
- `npm run setup` writes a random `BETTER_AUTH_SECRET` into a new `.env`. `POLAR_API_KEY` and `POLAR_WEBHOOK_SECRET` are gone from `.env.example`: nothing read them, so you can remove them.
- The log hides more credentials: access, refresh, ID, cart and guest tokens, client and storage keys, new passwords, and the setup and health token headers.

### Custom code

- `server.js` imports `#/libs/config/check.server.js` before anything else. If you start the app from a file of your own, import it first there too. Scripts, migrations and tests are not checked.

## Report accuracy, imported stock and rate limits

### Shop owners

- **Reports show other figures than before.** Orders with the status _confirmed_ (paid through a payment provider) count as paid, checkout conversion is no longer always 0 %, and placed orders are no longer counted as abandoned checkouts. The dashboard's total revenue leaves out unpaid and cancelled orders. Reviews of buyers with a _confirmed_ order are marked as verified purchases; earlier reviews keep their mark.
- **Amounts in different currencies are no longer added up.** Reports cover one currency, the shop's unless you choose another; the choice appears when there are orders in several. The dashboard shows the revenue in other currencies below the total.
- Report days are UTC days. Without a start date a report begins with the whole day 30 days before its end. Sales of deleted products appear as _Uncategorized_.
- **The CSV import sets stock for good.** `inventory_count` was overwritten by the next sale or restock. It is the stock across all locations, as in the export: the default location takes what the others do not hold. An empty count now leaves the stock alone (it was set to 0), and a row whose count is not a whole number, or less than the other locations hold, is reported and not imported. Variants imported before the upgrade may show a stock that the next sale changes: import them again or set their stock on the product page.
- **Rate limits also count over all pages.** A client (IP address) may send five times a limit's requests a minute in total, for example 100 to the account pages and 1,500 to the admin API, next to the limit for each URL. Behind a proxy, check that `TRUST_PROXY` is right, or all shoppers share one budget.
- Logs no longer contain gift card codes, or the tokens and keys of URLs (`[REDACTED]`). Logs written before may: restrict access to them, or delete them.

### API clients

- `POST /api/v1/products/:productId/reviews` needs proof for `customerId`: the customer's session or an API key with the `orders:write` scope ([api.md](../api.md)). It answers with the public fields of the review, without the customer's email address.
- The report endpoints take `currency` and name the currency of their amounts. The overview has `byCurrency`.
- Page numbers stop at 1,000,000.

### Custom code

- `resolveReportCurrency` (`#/core/reporting/index.server.js`) gives the currency of a report; `buildPaidOrderWhere` filters by `currency` when it is given one.
- `setTotalQuantity` (`#/core/inventory/locations/index.server.js`) sets a variant's stock across locations. `parsePage` (`#/libs/db/pagination/index.server.js`) reads a page number.
- In test processes the logger writes to stderr.
