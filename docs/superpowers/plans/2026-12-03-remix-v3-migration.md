# Remix v3 Migration Plan

> **Status (2026-12-03):** Approved direction: a full switch to Remix v3, with React removed (see the decision in §0). **Phase 0 is done** (verdict: go). See [Phase 0 findings](../specs/2026-12-03-remix-v3-phase-0-findings.md); changes it made to this plan are marked _(Phase 0)_. The phases are ordered so each one can ship to `master` on its own.

**Goal:** Replace React Router 8 (framework mode + Vite) with Remix v3 as bermooda's application framework. Lean on Remix's built-in packages (router, middleware, cookies, assets, static files, compression, component runtime, headless UI) and remove as many third-party runtime and dev dependencies as possible.

**Hard constraints:**

1. **Themes and plugins keep working as intended.** The discovery, registration, engine check, settings, slots, hooks, providers, and dispatcher behavior described in [docs/themes.md](../../themes.md) and [docs/plugins.md](../../plugins.md) stay the same. Only the UI layer (how a component is written) changes.
2. **Admin design is frozen.** Markup, Tailwind classes, spacing, colors, dark mode, and interaction behavior must look and behave the same. The admin is ported, not redesigned. A pixel-diff gate enforces this (see Phase 0).

**Target stack:** `remix` 3.x (`remix/router`, `remix/routes`, `remix/component`, `remix/assets`, `remix/node-fetch-server`, `remix/middleware/*`, `remix/cookie`), `@remix-run/ui`, Tailwind CLI, Prisma 7 (unchanged), better-auth (unchanged), LiteQuu (unchanged), pino (unchanged).

---

## 0. The fact that shapes everything: Remix v3 is not React

Remix 3 is stable: `3.0.0` was the first stable release and `v3.3.0` is the latest on GitHub. It is **not** a newer React Router. It ships its own component runtime (`remix/component`, with JSX via `jsxImportSource: "remix/component"`). Components are a setup function that returns a render function, use `handle.update()` instead of hooks, attach events with `mix={[on('click', …)]}`, and hydrate only the parts wrapped in `clientEntry(import.meta.url, …)`. It has no `loader`/`useLoaderData`, no `useFetcher`/`useNavigation`, and no nested route modules. Routes are explicit maps whose handlers return `Response`s.

So "switch to Remix v3" means:

| Layer                                                       | Size today                             | Effort                                                        |
| ----------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------- |
| Domain (`app/core`), infra (`app/libs`), Prisma, auth, jobs | most of the code                       | **Almost none.** It is framework-agnostic already.            |
| API, webhook, and resource routes (return `Response`)       | ~40 modules                            | Low. Handler bodies stay, signatures change.                  |
| Page routes (loader + action + component)                   | ~180 modules, 183 loaders, 140 actions | High. Every module is rewritten as a handler plus a view.     |
| Admin UI components                                         | 59 components, 34 import react-router  | High. Mechanical JSX, but every hook and every state changes. |
| Theme (`@bermooda/theme-default`)                           | 32 components                          | High. The contract stays, the implementation is rewritten.    |
| Email templates (`@react-email/*`)                          | 25 files                               | Medium. Static markup, ported to `renderToString`.            |

**Decision (2026-12-03): full switch to Remix v3, React removed.** The team knows Remix v3 does not use React and accepts that the whole UI layer is rewritten on `remix/component`: admin, theme, plugin UI, and emails. Staying on React Router 8 (the React continuation of Remix v2) and a hybrid that keeps React for rendering were both considered and rejected. The end state has no `react`, `react-dom`, or `react-router` dependency anywhere in the platform or in first-party extensions. Do not reopen this in later phases. Plan work so React is gone at the end of Phase 6.

---

## 1. Strategy: strangler, not big-bang

React Router's `createRequestHandler(build)` is a plain Fetch handler. Phase 1 puts a **Remix v3 router in front as the real server** and mounts the React Router build as a catch-all fallback. From then on, each route group moves from the fallback to native Remix handlers and ships on its own. React Router and Vite are deleted when the fallback serves nothing.

```
                 ┌──────────── remix/router (server.js) ────────────┐
request ──► static · compression · logger · bootstrap · rate-limit
                 │  native Remix routes (grows every phase)          │
                 │  └─ fallback: '*' → React Router request handler  │  (shrinks to zero)
                 └───────────────────────────────────────────────────┘
```

Rules that apply in every phase:

- A URL is served by exactly one side. When a group moves, its entries leave `app/routes.js` (React Router) and enter the Remix route map in the same PR.
- **Themes are all-or-nothing.** A theme is either React or Remix components. The storefront therefore moves as one block (Phase 4), together with the `theme-default` release.
- Admin sections move one nav group at a time, each behind the visual gate.
- Conventional Commits. Phase 4 is `feat!` and starts the next major. release-please owns the version.

---

## 2. Target architecture

### 2.1 Server entry and routing

- **`server.js`** (new, repo root) does the following:
  - Calls `registerBuiltins()` and awaits `whenReady()`. This moves out of `app/entry.server.jsx`.
  - Builds the router with `createRouter({ middleware: [...] })`: `staticFiles('./public')`, compression, logger, asset server, and the error middleware.
  - Serves it with `serve()` or `http.createServer(createRequestListener(router.fetch))` from `remix/node-fetch-server`.
  - Reads `PORT` through the existing `#/libs/config/port`.
- **`app/routes.js` stays the single URL map** (the existing CLAUDE.md rule), but now exports a `route({...})` map from `remix/routes`. It keeps the same URLs and the same names. Route names give typed `href()` generation, which replaces hand-built URL strings in themes.
- **`app/router.js`** (new) wires the map to handlers with `router.map(routes.x, controller)`. It mounts surfaces with `router.mount('/admin', …)`, `router.mount('/api/v1', …)`, and so on.
- **`app/routes/**` keeps its directory layout** (`storefront/account/orders.jsx`, `webhooks/$provider.jsx`). Each module now exports a controller (`actions: { index, show, create, … }` or a `GET`/`POST` handler pair) instead of `loader`/`action`/default component.

| React Router concept                                          | Remix v3 replacement                                                                                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loader` + default component                                  | `GET` handler: load data, `return render(ctx, <Page {...data} />)`                                                                                 |
| `action` + `useActionData`                                    | `POST` handler. Success: redirect (PRG). Validation error: re-render the same page with `actionData` and status 400/422                            |
| Layout routes (`_layout.jsx` loaders)                         | Middleware that loads layout data into context (`createContextKey`), plus a layout component that `render()` wraps around the page                 |
| `useRouteLoaderData`, `useMatches`                            | `context.get(key)` on the server. Component context (`handle.context`) in views                                                                    |
| `export const middleware = [...]`                             | Action or controller middleware. Same `(context, next)` shape                                                                                      |
| `meta`, `links`, `handle.htmlClass`                           | Props of the `Document` component (`title`, `meta`, `htmlClass`, `bodyClass`)                                                                      |
| `ErrorBoundary`, `isRouteErrorResponse`                       | Router error middleware: `handleError` (logging + alerting, unchanged), then render the error page. Unmatched → `NotFoundPage`                     |
| `redirect`, `data`                                            | `createRedirectResponse` / `Response.json` / `remix/response/*`                                                                                    |
| `<Link>`, `<Form>`                                            | Plain `<a href>` / `<form method="post">`. `run()` enhances navigation in the browser                                                              |
| `useNavigation` (15), `useFetcher` (12), `useRevalidator` (3) | Islands (`clientEntry`) that use the `rmx:navigation` event for pending UI and `<Frame>` + `frame.reload({ method, body })` for in-place mutations |
| `useSearchParams`, `useLocation`                              | `context.url` on the server, passed as props. `location` inside islands                                                                            |

### 2.2 Rendering and the client

- The built-in `render({ assets })` middleware from `remix/middleware/render` provides `context.render(element, init)`: streaming, frames, and client-entry resolution through the asset server. _(Phase 0)_ bermooda only adds `Document` + surface-layout wrappers on top, so there is no custom renderer.
- `app/document.jsx` ports `root.jsx`: the `<html>` and `<head>` shell, the color-mode inline script (verbatim), the favicon, the Inter font links, `ImportMap`, `lang` from the i18n context, and the html/body classes. Same output as today.
- **Islands:** only interactive pieces become `clientEntry`. Examples: the color-mode toggle, command palette, toaster, sortable list, product editor widgets, POS, Stripe payment element, cart quantity steppers, and locale/currency switchers. Everything else is server-rendered HTML with no JS. This is where most of the bundle saving comes from.
- **Assets:** `createAssetServer` from `remix/assets` (oxc + lightningcss) compiles client entries on demand in dev. In production it uses `fingerprint: true, minify: true`. **Tailwind is not supported by `remix/assets`**, so `app/styles/app.css` is built by `@tailwindcss/cli`. The existing `sync-extension-tw-sources.mjs` keeps theme and plugin class scanning working. The CLI runs in `--watch` mode in dev and before start in prod.
- **JSX runtime per directory** _(Phase 0)_: both node-tsx and `remix/assets` read `jsxImportSource` from the nearest `tsconfig.json` and **ignore `@jsxImportSource` pragmas**. Remix code lives under folders with a `tsconfig.json` (`"jsxImportSource": "remix/component"`). Until Phase 6, React files have none.
- **Runtime-first:** the server runs from source through `remix/node-tsx`, with no server bundle. **This removes the whole `ssr.noExternal` / nested-extension-deps workaround in `vite.config.js`.** Node resolves `app/themes/<slug>/node_modules` natively. (`install-extension-deps.mjs` stays; only the bundling workaround goes.)

### 2.3 Data, auth, cookies, middleware

| Concern                               | Decision                                                                                                                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma                                | **Keep.** `remix/data-table` is a query toolkit, not a drop-in ORM. Swapping it would mean rewriting the schema, migrations, both adapters, and `app/core`, which is out of scope.                                                                                      |
| better-auth (dual admin/customer)     | **Keep.** It is a Fetch handler. Mount `auth.handler(request)` at `/auth/admin/*` and `/auth/customer/*`. `adminAuthMiddleware`/`customerAuthMiddleware` become Remix middleware that put the session in context. `remix/auth` lacks the 2FA and admin features in use. |
| Theme, locale, and currency cookies   | `remix/cookie` replaces the hand-rolled parsing in `#/utils/theme.server` and `app/core/i18n`.                                                                                                                                                                          |
| Rate limiting                         | Port `rateLimitMiddleware` to the `(context, next)` signature. The logic is unchanged.                                                                                                                                                                                  |
| Cross-origin protection               | Add `remix/middleware/cop` to the storefront and admin form surfaces. This is new protection, not parity. Exclude `/webhooks/*` and API-key routes.                                                                                                                     |
| Uploads                               | `remix/middleware/form-data` + `remix/form-data-parser` for streaming multipart (admin media and import). Storage stays in `app/core/storage`.                                                                                                                          |
| Static files, compression, access log | `remix/middleware/static`, `remix/middleware/compression`, `remix/middleware/logger` (piped into pino).                                                                                                                                                                 |
| Env loading                           | `node --env-file=.env` (Node ≥ 24). This drops `dotenv`.                                                                                                                                                                                                                |

### 2.4 Shared UI kit (replaces React-only libraries)

These are built once in Phase 3 and used by both admin and themes:

- `app/components/ui/icons/`: generated components that use the **same SVG paths** as Heroicons (from the MIT `heroicons` SVG set, via a script). It keeps the same names (`Bars3Icon`, …), so the admin and theme render pixel-identical icons. Used in 50 files.
- Menu, toast, popover, combobox, listbox, select, and tabs come from `@remix-run/ui/*` (headless, **0.x and self-described unstable**: pin it exactly, and wrap every primitive in `app/components/ui/` so API churn stays in one place). _(Phase 0)_ `@remix-run/ui` owns its state attributes, so instead of emulating Headless UI the admin class strings get a one-time mechanical variant mapping: `data-focus:` → `data-highlighted:`, `data-active:`/`data-open:` → `aria-expanded:`. Headless `anchor` gap and offset map to `offset`/`offsetX`. Spike C showed this gives **0 px** difference.
- **Dialogs use the native `<dialog>` element** _(Phase 0: `@remix-run/ui` has no dialog)_: `showModal()` gives focus trapping, Escape and the top layer. `Transition` `data-closed:` classes are kept and toggled by the island.
- **Islands derive initial state from the request** _(Phase 0)_, e.g. color mode from the `theme` cookie, never from `window` during render. Otherwise hydration mismatches.
- The sortable list replaces `@dnd-kit` (one component, `admin/sortable-list.jsx`). It is a native pointer- and keyboard-driven island that must keep keyboard reordering.
- `cx()` is a ten-line utility that replaces `clsx`.
- `<PendingButton>`, `<ConfirmForm>`, `<FetcherForm>` are islands that cover the `useNavigation` and `useFetcher` patterns, so routes don't reimplement them.
- `useT` and `useFormatPrice` become component-context readers. The i18n provider sets `{ t, locale, currency }` once per request.

---

## 3. Themes: contract v2

**Unchanged** (the "works as intended" guarantee):

- The folder layout, `package.json` identity (`name`, `bermooda.slug`, `bermooda.engine`, `bermooda.settings`), and `defineTheme({ components })`.
- `REQUIRED_COMPONENTS` and the route-required component names. Every component receives **the same props** as today (loader data → props, `themeSettings`, `slotBlocks`).
- Discovery, slug and folder checks, soft-skip of malformed or incompatible themes, the `activeTheme` setting, cache invalidation, `loadStorefrontPageContext`, slot names, `SlotBlocks` + `slotProps`, i18n under `i18n/<locale>.json`, and the relative-import rule inside themes.
- Layout ownership. Pages self-wrap with `Layout`. `/apps/:pluginId/*` is the only route-owned `Layout`.

**Changed:**

- Components are `remix/component` components. Interactive parts are `clientEntry` modules in `public/` folders inside the theme (the browser-reachable boundary).
- **Package additions** _(Phase 0)_: `package.json` gets `"type": "module"` (node-tsx loads `.jsx` as CommonJS otherwise). The theme root ships a `tsconfig.json` with `"jsxImportSource": "remix/component"`. Browser-reachable npm dependencies are declared in `bermooda.browserPackages` (e.g. `["@stripe/stripe-js"]`), and the asset server allowlist is generated from it, because nested extension `node_modules` are not covered by `allowPackages`. The same three rules apply to plugins with UI.
- Router primitives become platform primitives: `<a href={routes.product.href({ slug })}>`, `<form method="post">`. The theme SDK (`#/core/storefront/sdk`) re-exports `routes`, `useT`/`useFormatPrice` equivalents, `SlotBlocks`, the UI kit, and the icons, so themes never import router internals.
- **Discovery is runtime, not `import.meta.glob`.** `app/core/themes/index.server.js` reads `app/themes/*/package.json` with `fs` and `import()`s `index.js` at bootstrap. `storefront-components/index.js` loses its lazy-chunk and `use()` machinery. Rendering is on the server, and the browser fetches only the active theme's islands that are actually on the page. That keeps the current "inactive themes cost shoppers nothing" property with less code.
- `bermooda.engine`: the platform goes to the next major in Phase 4. React themes declare `>=0.x` ranges, so they fail the engine check and are **soft-skipped with the existing "Skipping incompatible theme" log**. Add an admin notice on the Themes page so merchants see why. `theme-default` ships `bermooda.engine: ">=1.0.0"` (or whatever the next major is) in lockstep.
- `theme-default` peer dependencies: `react`, `react-dom`, `react-router`, `@heroicons/react`, and `clsx` become `remix`. `@stripe/react-stripe-js` is replaced by `@stripe/stripe-js` used directly inside the payment-element island.

## 4. Plugins: contract v2

**Unchanged and fully compatible.** Server-only plugins need **no code change**: `definePlugin`, `defineHooks`, `defineProvider(s)`, `ctx`, before-hooks and `deny`, `PluginData`, settings (including encrypted passwords), the enable/disable lifecycle, ordering, and i18n are all framework-agnostic. `@bermooda/plugin-resend` is in this group, and its `engine: ">=0.1.0"` already allows the new major. A test should load it under the new bootstrap to confirm it.

**UI-bearing plugins:**

- The route descriptor **shape is kept**: `{ path, loader?, action?, Component }`. The `/admin/plugins/:pluginId/*` and `/apps/:pluginId/*` dispatchers are rewritten as Remix handlers with the same policies: admin ignores enabled state, `/apps` requires enabled, 404 for unknown, 405 when no `action`, the core `save-settings` intent, and the theme `Layout` wrapper on `/apps`.
  - `GET` calls `loader`, then renders `Component` with `{ loaderData, params }`.
  - `POST` calls `action`. A returned `Response` passes through. Plain data re-renders with `{ loaderData, actionData, params }`. The page props plugins see today stay the same.
- `Component` and `blocks` entries become `remix/component` components (the breaking part). Blocks render on the server inside `SlotBlocks`, which also removes today's oddity of component references traveling through loader data.
- The server/client file split (`routes/index.server.js` + `routes.client.js`) is no longer needed. Rendering is on the server, so the dispatcher accepts `Component` on the server descriptor. It still reads `routes.client.js` when present and merges by `path`, so existing plugins keep their layout. Delete the `*.client.js` stubbing workaround note in `app/core/plugins/admin-routes.js`.
- Discovery moves from `import.meta.glob` to the same runtime `fs` + `import()` scan as themes (`registry.server.js`, `admin-routes.js`, `storefront-routes.js`).

---

## 5. Phases

Each phase ends with `npm run lint`, the relevant `npm run test` projects, a production build/start smoke test, and `scripts/check-extension-smoke-build.mjs` (adapted in Phase 1).

### Phase 0: Spikes and guardrails (no production change)

- [x] **Spike A, runtime:** Prisma, better-auth, LiteQuu and bootstrap run from source under `remix/node-tsx` (boot ~190 ms). **Prod runs from source.** Found the dual-module-graph hazard and its fix, and that Node needs a loader shim for `#/`, 2,325 extensionless imports, JSON imports and `import.meta.glob`.
- [x] **Spike B, assets:** Tailwind CLI output matches Vite's (74,023 vs 74,026 B). A theme island with a theme-only npm package, a `#/` helper and a sibling module hydrates. Fingerprinting and immutable caching work. JSX runtime must come from `tsconfig.json`.
- [x] **Spike C, admin fidelity:** Admin shell + dashboard rebuilt: **0 px** difference in all static, menu and nav states (light/dark, desktop/mobile). Dashboard JS on the wire went from 190 KB to 76 KB. The editor form was not covered; it moves to the Phase 3 UI-kit fixtures.
- [x] **Visual baseline:** `scripts/admin-visual-baseline.mjs` (`npm run visual:admin`) covers 67 pages × light/dark × desktop/mobile (268 screenshots, zero run-to-run noise). Seeded dates are relative to seeding, so capture baseline and candidate **in the same job against the same database** instead of storing baselines. Wiring it into CI is a follow-up.
- [x] **HTTP contract tests:** `scripts/http-contract.mjs` (`npm run contract:record` / `contract:verify`) holds 123 contracts in `test/contract/http-contract.snapshot.json`. They are identical through the Spike A Remix front server. The run exposed 5 existing API bugs (see findings); fix them in separate PRs and re-record.
- [x] Pin `remix` (3.3.0) and `@remix-run/ui` (0.14.0) to exact versions, as dev dependencies until Phase 1.

### Phase 1: Remix server shell with React Router fallback

- [ ] Add `server.js`. Move bootstrap out of `entry.server.jsx`. Add static, compression, logger, and error middleware. Forward unmatched requests to React Router's `createRequestHandler(build)` through `createRouter({ defaultHandler })`.
- [ ] _(Phase 0)_ **One module graph:** build the React Router server bundle with `#/core|libs|utils|emails` and `#bermooda.config` external (`spikes/remix-v3/runtime/vite.shared-graph.config.js`). Otherwise bootstrap, registries, caches and schedulers run twice.
- [ ] _(Phase 0)_ Node loader hooks for `#/` aliases, extensionless imports and `import.meta.glob` (from `spikes/remix-v3/runtime/`, moved to `scripts/`). Add `with { type: 'json' }` to `app/core/extensions/engine.server.js`.
- [ ] _(Phase 0)_ `"type": "module"` in `bermooda/theme-default` and first-party plugin packages (harmless under Vite). Set `engines.node` to `>=24.3` (required by `remix`). Move `remix` and `@remix-run/ui` to `dependencies`.
- [ ] Update the `dev` and `start` scripts and the `Dockerfile`. Drop `@react-router/serve` and `isbot` (bots get the same fully rendered HTML). Replace `dotenv` with `--env-file`.
- [ ] CLI (`bermooda/cli`): update `commands/dev.js`, the help text, the `update-merge.js` managed-file list (`server.js`, `app/router.js`, later removal of `react-router.config.js`/`vite.config.js`/`entry.server.jsx`/`root.jsx`), and the ignore list in `download.js`.
- [ ] Update CLAUDE.md, AGENTS.md, and `.cursor/rules` **now**. Record that the project is moving fully to Remix v3 and dropping React (link this plan). New routes and components are written for Remix v3 and `remix/component`. React and React Router code is legacy and must not be extended. Without this, agents keep adding React Router modules.

### Phase 2: Non-UI routes

- [ ] Decide the handler layout _(Phase 0)_: adopt Remix's `app/actions/<name>/controller.jsx` convention, which `remix routes` and `remix doctor` check, or keep `app/routes/**` as handler modules. `app/routes.js` stays the URL map either way.
- [ ] Move `/api/v1/*`, `/api/admin/v1/*`, `/webhooks/:provider`, `/auth/admin/*`, `/auth/customer/*`, `/health`, `/robots.txt`, `/sitemap.xml`, `/api/set-locale`, and `/api/set-currency` to native handlers. Bodies are mostly unchanged because they already return `Response`.
- [ ] Port `rateLimitMiddleware`, API-key middleware, and the auth middlewares to the `(context, next)` signature.
- [ ] Port route tests from React Router `loader({ request })` calls to `router.fetch(new Request(...))`. Retire `supertest`.
- [ ] `npm run contract:verify` passes against the new handlers before each PR merges.

### Phase 3: Rendering foundation and emails

- [ ] `Document`, `render()`, the error page, `NotFoundPage` fallback, the i18n/currency/color-mode component context, and island conventions.
- [ ] The UI kit (§2.4): generated icons (from `spikes/remix-v3/admin-shell/generate-icons.mjs`), `cx`, native-`<dialog>` Dialog, and Menu, Toast, Popover, Combobox, Tabs wrappers over `@remix-run/ui`. Also the `data-focus:`/`data-active:` class-variant codemod, the sortable list, and the form islands. Each primitive gets a fixture page in dev and visual tests. **Include an editor form fixture** (inputs, validation errors, pending state, locale tabs), which Spike C did not cover.
- [ ] Emails: port the 25 `@react-email` templates and components to `remix/component` + `renderToString`. Keep the markup and inline styles. Snapshot the rendered HTML of every template before and after and diff it, since email clients are unforgiving. This step is independent and can run in parallel with Phase 2.
- [ ] Runtime theme and plugin discovery (§3, §4). It replaces `import.meta.glob` for server-side discovery. The React side keeps its globs until Phase 4.

### Phase 4: Storefront and theme contract v2 (`feat!`, next major)

- [ ] Move all storefront routes at once: home, catalog, search, cart, checkout, thank-you, account (public and protected), CMS pages, and the `/apps/:pluginId/*` dispatcher. Layout loaders become middleware.
- [ ] Theme SDK (`#/core/storefront/sdk`). `getStorefrontComponent` becomes a synchronous server lookup.
- [ ] `bermooda/theme-default`: port all 32 components. Use islands for the cart, checkout steps, Stripe payment element, account address editor, catalog filters, and locale/currency switchers. Bump `engine`. Release in lockstep with this phase.
- [ ] Slot blocks render on the server. The plugin storefront dispatcher keeps the descriptor shape (§4).
- [ ] Update `docs/themes.md` and `docs/plugins.md` (contract v2 sections plus a short "porting a React theme or plugin" guide). Add the admin "incompatible theme" notice.
- [ ] Storefront end-to-end checks: browse, add to cart, currency switch, checkout with Stripe test mode and manual payment, register, login, reset password, return request, wishlist, and a plugin `/apps` page with a slot block.

### Phase 5: Admin, one nav group at a time (design frozen)

Port order (simplest first, so the UI kit matures before the hard screens):

1. Auth pages (login, 2FA, forgot/reset password, logout) and the admin shell (`_layout`, command palette, color mode)
2. Dashboard, audit log, reports, read-only lists
3. CRUD lists and editors: customers, groups, companies, categories, collections, pages, menus, discounts, gift cards, price lists, channels, API settings, webhooks, settings, users, themes, plugins (plus the plugin admin dispatcher)
4. Orders (detail, fulfillment, refunds), returns, shipments, quotes, subscriptions, inventory
5. Product editor (sortable media and variants), marketing (campaigns, segments, sequences), import, POS

Each group PR:

- [ ] Keeps markup and class strings verbatim. `className` works in `remix/component`, so class strings copy unchanged.
- [ ] Passes the visual baseline diff (light and dark, desktop and mobile; baseline and candidate captured in the same job) and keyboard and focus behavior checks on menus, dialogs, and comboboxes. Diffs that fix existing bugs (e.g. the React drawer's sticky-header stacking) get an explicit reviewer sign-off.
- [ ] Removes its entries from the React Router `app/routes.js` and adds them to the Remix map.

### Phase 6: Remove React Router, React, and Vite

- [ ] Delete the fallback, `react-router.config.js`, `vite.config.js`, `app/entry.server.jsx`, `app/root.jsx`, and the Vite-only code (`import.meta.env.SSR` branches, the lazy theme globs).
- [ ] _(Phase 0)_ Codemod imports to explicit file extensions and map `#/*` through `package.json` `"imports"`, then delete the Node loader hooks. Update the CLAUDE.md "no file extensions" rule. Move the root `tsconfig`/`jsconfig` to `"jsxImportSource": "remix/component"` and drop the per-folder ones.
- [ ] Remove dependencies (§6). Remove the oxlint React and React Router rules and add rules that block `react` and `react-router` imports in `app/**`, `app/themes/**`, and `app/plugins/**`.
- [ ] Final CLAUDE.md, AGENTS.md, and `.cursor/rules/ecommerce-architecture.mdc` rewrite: the React Router sections become Remix v3 equivalents (route map, controllers, middleware, islands).

### Phase 7 (optional): Tests on `remix/test`

- [ ] Move the `server` Vitest project to `remix/test` + `node:test` and the `unit` (happy-dom) project to `remix/component/test`. Then remove `vitest`, `@vitest/coverage-v8` (use `node --experimental-test-coverage` and keep the 80 % `app/core` threshold), and `happy-dom`. This phase is separate on purpose: it touches about 300 test files and is not required by the framework switch. Until it is done, Vitest keeps `vite` as a dev-only transitive dependency.

---

## 6. Dependency outcome

**Removed (27):**

| Package(s)                                                                                 | Replaced by                                               |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `react-router`, `@react-router/dev`, `@react-router/node`, `@react-router/serve`           | `remix/router`, `remix/routes`, `remix/node-fetch-server` |
| `react`, `react-dom`, `@types/react`, `@types/react-dom`                                   | `remix/component`                                         |
| `vite`, `@tailwindcss/vite`                                                                | `remix/assets` + `@tailwindcss/cli`                       |
| `@headlessui/react`, `sonner`                                                              | `@remix-run/ui` (dialog, menu, toast, …)                  |
| `@heroicons/react`                                                                         | Generated local icon components (same SVG paths)          |
| `@dnd-kit/react`, `@dnd-kit/helpers`                                                       | Native sortable-list island                               |
| `@stripe/react-stripe-js`                                                                  | `@stripe/stripe-js` directly                              |
| `@react-email/body`, `@react-email/components`, `@react-email/render`                      | `remix/component/server` `renderToString`                 |
| `isbot`, `dotenv`, `clsx`                                                                  | Not needed / `node --env-file` / `cx()`                   |
| `@testing-library/dom`, `@testing-library/react`, `@testing-library/jest-dom`, `supertest` | `remix/component/test`, `router.fetch()`                  |
| `happy-dom`, `vitest`, `@vitest/coverage-v8` (Phase 7)                                     | `remix/test`, `node:test`                                 |

**Added (3):** `remix`, `@remix-run/ui`, `@tailwindcss/cli`.

**Kept deliberately:** Prisma (+ adapters, `pg`), `better-auth`, `bcryptjs`, `@sturmfrei/litequu`, `pino`/`pino-pretty`, `stripe`, `@stripe/stripe-js`, `nodemailer`, `resend`, `@aws-sdk/client-ses`, `pdfkit`, `sharp`, `semver`, `telegraf`, `@isaacs/ttlcache`, `tailwindcss`, `oxlint`, `oxfmt`. These are domain integrations with no Remix equivalent, or the Remix equivalent (`data-table`, `remix/auth`) is not a like-for-like swap.

---

## 7. Risks

| Risk                                                                                      | Mitigation                                                                                                                                                               |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UI rewrite size (~180 page routes, 59 admin components, 32 theme components, 25 emails)   | Strangler phases. Mechanical JSX carries over. Shared islands for the recurring `useFetcher`/`useNavigation` patterns.                                                   |
| Admin visual drift (focus rings, transitions, portal stacking, `data-*` state variants)   | Spike C showed 0 px for the shell. Pixel-diff gate on every admin PR. Class-variant codemod onto `@remix-run/ui` attributes                                              |
| Remix 3 API churn (young major; `remix/ui` → `@remix-run/ui` already moved)               | Exact version pins. Upgrade deliberately. Thin wrappers (`render()`, UI kit, theme SDK) so churn hits one place.                                                         |
| Third-party React themes and plugins break                                                | Engine soft-skip already exists. Admin notice, porting guide, unchanged descriptor and props contracts. The ecosystem is first-party today, so breaking now is cheapest. |
| Lost client interactivity (command palette, POS, product editor, checkout)                | Port these last within their phase, with Playwright flows per island                                                                                                     |
| Tailwind outside the asset pipeline                                                       | Tailwind CLI watch plus the existing extension-sources sync. Spike B confirms it.                                                                                        |
| Two pipelines during transition (Vite for the fallback, `remix/assets` for native routes) | Accepted temporarily. Removed in Phase 6.                                                                                                                                |

## 8. Repositories touched

| Repo                     | Change                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `bermooda/bermooda`      | Everything above                                                                                    |
| `bermooda/theme-default` | Full component port in Phase 4, peer dependencies, `engine` bump                                    |
| `bermooda/cli`           | Phase 1 (dev command, managed-file list, download ignore list), Phase 6 (remove React Router files) |
| `bermooda/plugin-resend` | None. Server-only. Add it to the Phase 4 compatibility test.                                        |
| `bermooda/mcp`           | None. No framework coupling (talks to the REST API, which keeps its contract).                      |
