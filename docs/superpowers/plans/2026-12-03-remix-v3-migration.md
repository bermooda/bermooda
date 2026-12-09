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
- Conventional Commits, and **no breaking-change markers** (see §1.1). release-please owns the version.
- Leave every touched file cleaner than you found it (see §1.2).

### 1.1 Releases: stay below 1.0

bermooda is pre-v1 (0.13.0 at the start of this plan). **No commit or PR title in this migration may trigger a breaking-change release** through release-please. This applies to every repository it touches.

- **Never use `feat!`, `fix!` or a `BREAKING CHANGE:` footer**, not even for the steps that are breaking (theme contract v2 in Phase 4, removal of React in Phase 6). Use `feat`, `fix`, `refactor`, and so on.
- Describe what breaks in the PR body and in the upgrade notes, `docs/upgrading/remix-v3.md` (created in Phase 1, extended by every phase that changes a contract). The changelog entry links there.
- **Safety net:** each 0.x repository's `release-please-config.json` sets `"bump-minor-pre-major": true` (and `"bump-patch-for-minor-pre-major": false`). A stray breaking marker then bumps the minor version (0.13 → 0.14), never to 1.0.0. Done in Phase 0 for `bermooda`, `theme-default`, `plugin-resend`, and `mcp`.
- `@bermooda/cli` is already 1.x, so a breaking marker there would release 2.0.0. Its migration changes stay backward compatible instead: it supports both the React Router and the Remix project layout until Phase 6 has shipped, so there is no reason for a marker.
- 1.0.0 is a deliberate product decision, not a side effect of this migration. When the team decides, release it with a `Release-As: 1.0.0` commit footer.
- `AGENTS.md` and `.cursor/rules/conventional-commits.mdc` carry the same rule for agents.

### 1.2 Clean up and improve along the way

The migration rewrites most of the UI and touches every route, which makes it the cheapest moment to pay down debt. Rules:

- **Every PR leaves the code it touches cleaner.** Delete dead code, merge duplicates, simplify, add JSDoc to changed exports, and add tests for the behavior you touched. Don't port a mess 1:1 when a simpler version is obvious.
- **Keep moves and changes apart.** A _move_ commit (React Router → Remix) keeps behavior, so the HTTP contract and visual gates stay meaningful. Bug fixes and improvements go in their own `fix:`/`refactor:`/`perf:` commits, in the same PR or a follow-up. Re-record the contract snapshot or visual baseline in the same commit that intentionally changes them, and say why.
- **The admin design freeze still applies to cleanups.** No visual change except fixes of visual bugs, each with reviewer sign-off on its diff (e.g. the drawer stacking bug found in Phase 0).
- **Record it.** Each phase below lists its known cleanup items. Add the ones you find while working, check them off, and note anything larger than a PR in the findings or a follow-up plan.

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
- **Contract marker, not a major version.** Because bermooda stays below 1.0 (§1.1), the semver `bermooda.engine` check cannot tell React themes apart: they declare ranges like `">=0.1.0"`, which every 0.x release satisfies. Add an explicit `bermooda.contract` field to `package.json` instead. A missing field means contract 1 (React); Remix themes declare `2`. From Phase 4 on, discovery **soft-skips contract-1 themes** with the same log-and-skip path as incompatible engines ("Skipping theme built for contract 1 (React)"). Add an admin notice on the Themes page so merchants see why. `theme-default` ships `"contract": 2` and `bermooda.engine: ">=0.N.0"`, where 0.N is the minor version that ships Phase 4, in lockstep.
- `theme-default` peer dependencies: `react`, `react-dom`, `react-router`, `@heroicons/react`, and `clsx` become `remix`. `@stripe/react-stripe-js` is replaced by `@stripe/stripe-js` used directly inside the payment-element island.

## 4. Plugins: contract v2

**Unchanged and fully compatible.** Server-only plugins need **no code change**: `definePlugin`, `defineHooks`, `defineProvider(s)`, `ctx`, before-hooks and `deny`, `PluginData`, settings (including encrypted passwords), the enable/disable lifecycle, ordering, and i18n are all framework-agnostic. `@bermooda/plugin-resend` is in this group. Its `engine: ">=0.1.0"` keeps matching because the platform stays 0.x, and it needs no `bermooda.contract` field: contract checks apply only to plugins with UI (`blocks`, admin or storefront routes). A test should load it under the new bootstrap to confirm it.

**UI-bearing plugins:**

- The route descriptor **shape is kept**: `{ path, loader?, action?, Component }`. The `/admin/plugins/:pluginId/*` and `/apps/:pluginId/*` dispatchers are rewritten as Remix handlers with the same policies: admin ignores enabled state, `/apps` requires enabled, 404 for unknown, 405 when no `action`, the core `save-settings` intent, and the theme `Layout` wrapper on `/apps`.
  - `GET` calls `loader`, then renders `Component` with `{ loaderData, params }`.
  - `POST` calls `action`. A returned `Response` passes through. Plain data re-renders with `{ loaderData, actionData, params }`. The page props plugins see today stay the same.
- `Component` and `blocks` entries become `remix/component` components (the breaking part). Plugins with UI declare `bermooda.contract: 2`. From Phase 4 on, contract-1 plugins with UI are soft-skipped like themes, and server-only plugins are unaffected. Blocks render on the server inside `SlotBlocks`, which also removes today's oddity of component references traveling through loader data.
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
- [x] Release safety net (§1.1): `bump-minor-pre-major: true` in `bermooda`, `theme-default`, `plugin-resend`, and `mcp`. The pre-1.0 commit rule is in `AGENTS.md` and `.cursor/rules/conventional-commits.mdc` of each repository.
- [x] Cleanup (§1.2): the guardrail scripts share `scripts/lib/` helpers (route flattening from `app/routes.js`, guarded local-SQLite access), use `node:util` `parseArgs`, no longer shell out to a `sqlite3` CLI, and report missing screenshots separately from real errors.

### Phase 1: Remix server shell with React Router fallback

- [x] Add `server.js`. Move bootstrap out of `entry.server.jsx`. Add static, compression, logger, and error middleware. Forward unmatched requests to React Router's `createRequestHandler(build)` through `createRouter({ defaultHandler })`. The router is `app/router.js`; the error middleware is `#/libs/error/middleware.server`.
- [x] _(Phase 0)_ **One module graph:** build the React Router server bundle with `#/core|libs|utils|emails` and `#bermooda.config` external (`sharedServerGraphPlugin` in `vite.config.js`; dev SSR keeps them external too). Bootstrap, theme registration and the scheduler each run once, in prod and dev.
- [x] _(Phase 0)_ Node loader hooks for `#/` aliases, extensionless imports and `import.meta.glob`, in `scripts/node-loader/` with tests. Add `with { type: 'json' }` to `app/core/extensions/engine.server.js`.
- [x] _(Phase 0)_ `"type": "module"` in `bermooda/theme-default` and first-party plugin packages (harmless under Vite). Set `engines.node` to `>=24.3` (required by `remix`). Move `remix` and `@remix-run/ui` to `dependencies`.
- [x] Update the `dev` and `start` scripts and the `Dockerfile`. Drop `@react-router/serve` and `isbot` (bots get the same fully rendered HTML). Replace `dotenv` with `--env-file`.
- [x] CLI (`bermooda/cli`, already 1.x, so changes must stay backward compatible per §1.1): detect the project layout (React Router or Remix `server.js`) and support both until Phase 6 has shipped. Update `commands/dev.js`, the help text, the `update-merge.js` managed-file list (`server.js`, `app/router.js`, later removal of `react-router.config.js`/`vite.config.js`/`entry.server.jsx`/`root.jsx`), and the ignore list in `download.js`. `bermooda update` also warns when an update moves a shop onto the Remix server and Node or an extension is not ready.
- [x] Update CLAUDE.md, AGENTS.md, and `.cursor/rules` **now**. Record that the project is moving fully to Remix v3 and dropping React (link this plan). New routes and components are written for Remix v3 and `remix/component`. React and React Router code is legacy and must not be extended. Without this, agents keep adding React Router modules.

Cleanup (§1.2):

- [x] Create `docs/upgrading/remix-v3.md` (§1.1). Every contract change in later phases adds a section to it.
- [x] Replace `console.error` in `app/entry.server.jsx` (moves to `server.js`) with `#/utils/logger.server`.
- [x] Move the spike loader hooks into `scripts/` with tests. Delete `spikes/remix-v3/` once Phase 1 has landed (its last copy: [bddf40d](https://github.com/bermooda/bermooda/tree/bddf40db844b6f76469f08edfe75bd77ed509658/spikes/remix-v3)).
- [x] Dead code the Remix server made obsolete: `ssr.noExternal` and `collectExtensionRuntimeDependencyNames` (extensions now run from source with their own `node_modules`), Vite's `server.port` block, the `#bermooda.config` alias, and the Docker and CI steps that deleted nested extension `node_modules`.

Phase 1 findings:

- **The contract snapshot did not reproduce from a fresh seed** (121/123 on `master`). It had been recorded on a database with an extra system audit-log entry, and a local `.env` that pointed `QUEUE_DATABASE_PATH` elsewhere left seeded events unprocessed. Re-recorded from a fresh seed in its own commit; only the audit-log shapes changed. Always record and verify against a fresh `migrate deploy` + `seed` with the default queue path.
- **Vite skips its builtin check for ids that match an alias.** With `#/` aliased to `app/`, external `#/core/…` ids came out as `/@id/#/core/…` in dev SSR. The alias now excludes the shared directories, and `environments.ssr.resolve.builtins` lists them (that option replaces Vite's defaults, so it also lists Node's builtins).
- **Dev needs `--conditions=development`.** Vite's dev SSR resolves `react-router` with the `development` condition and Node without it, which loaded two copies ("useRouteLoaderData must be used within a data router"). `scripts/dev.mjs` passes the condition to Node.
- **`remix/node-hmr` needs synchronous `registerHooks` and string sources.** It restarts only for modules it saw loaded with a string `source`; async `register()` hooks and `Buffer` sources for `.js` files made it miss every edit. The loader hooks are synchronous and decode first-party sources.
- **`node --watch` breaks pino's transport thread** ("this should not happen" from thread-stream), so dev restarts with `remix/node-hmr`, not `--watch`.
- **An extension without `"type": "module"` fails with a bare "Cannot use import statement outside a module".** The loader now checks first and throws an error that names the extension's `package.json` and links `docs/upgrading/remix-v3.md`.
- **The Docker image now ships `app/` source** (with extensions and their nested `node_modules`), `server.js`, `bermooda.config.js` and `scripts/node-loader/`. `bermooda.config.js` is read at startup, not inlined at build time.
- **`HOST`:** `react-router-serve` honored it, so `server.js` does too.
- **`remix/middleware/compression` runs Brotli at zlib's default quality 11:** ~300 ms per request for the 180 KB client entry, ~240 ms per HTML page, so pages hydrated ~200 ms later. The visual run caught it (logins submitted before hydration). `app/router.js` sets quality 4, as Express `compression` did; output and timing now match `react-router-serve`. Static assets could be precompressed at build time later.
- **Follow-up:** rate limiting can use the socket address now that the app owns the server: `createRequestListener` passes the client address to the fetch handler ([audit](../../audits/app-utils.md)). Not done in Phase 1 to keep behavior identical. _Done in Phase 2._

### Phase 2: Non-UI routes

- [x] Decide the handler layout _(Phase 0)_: adopt Remix's `app/actions/<name>/controller.jsx` convention, which `remix routes` and `remix doctor` check, or keep `app/routes/**` as handler modules. `app/routes.js` stays the URL map either way.

  **Decision (2026-12-04): handler modules stay in `app/routes/`.** Reasons:
  - The CLI checks would not run. `remix routes` and `remix doctor` (3.3.0) load only `app/routes.ts` and look for `app/actions/**/controller.{ts,tsx,js,jsx}`. bermooda writes JavaScript (`app/routes.js`), so adopting `app/actions` would buy the directory names without the tooling.
  - It is the layout §2.1 and the CLAUDE.md route rules already describe (nested directories, `$param` file names, no `.server` in route file names), and a module keeps its path when it moves, so history and review diffs stay readable.
  - During the strangler, one tree holds both sides, and `app/routes.js` says which side owns a URL.

  How it works:
  - `app/routes.js` keeps the React Router config as its default export and adds the Remix route map as the named export `routes` (`route()` from `remix/routes`). The map mirrors the file tree: `app/routes/api/admin/v1/products/$id.js` handles `routes.api.admin.v1.products.$id`, whose leaves are its methods (`show`, `update`, `destroy`, …). `app/routes.js` imports only packages, so `scripts/lib/route-patterns.mjs` can still load it with plain Node.
  - Every handler module default-exports a controller (`createController(routes.<node>, { middleware?, actions })`) for its node. Route-level middleware (the old `export const middleware`) becomes controller middleware.
  - A `_layout.js` exports the middleware of a group (the old `_layout.jsx` middleware). `app/router.js` maps each controller and prepends its layout's middleware, the way React Router ran layout middleware for the routes listed under the layout in `app/routes.js`.
  - Handler modules without JSX use `.js`.

- [x] Move `/api/v1/*`, `/api/admin/v1/*`, `/webhooks/:provider`, `/admin/auth/*`, `/account/auth/*`, `/health`, `/robots.txt`, `/sitemap.xml`, `/api/set-locale`, and `/api/set-currency` to native handlers. Bodies are mostly unchanged because they already return `Response`.
- [x] Port `rateLimitMiddleware`, API-key middleware, and the auth middlewares to the `(context, next)` signature. The rate limiter keys on the socket address when no trusted proxy header names the client (audit O1).
- [x] Port route tests from React Router `loader({ request })` calls to `router.fetch(new Request(...))` (`fetchApp` in `app/test/helpers/router.js`). Retire `supertest`.
- [x] `npm run contract:verify` passes against the new handlers before each PR merges.

Cleanup (§1.2):

- [x] Fix the five API bugs the contract snapshot recorded (Phase 0 findings), each as its own `fix:` commit with a re-recorded snapshot: empty-body product creation, 500 on unknown cart line, 500 on bad catalog params, 400 instead of 405 on `GET /webhooks/:provider`, and 409 instead of 401 on setup without a token.
- [x] Delete the hand-written `requireMethod` checks (70 route files, with `requireOneOfMethods` and `methodNotAllowedResponse`). Method-specific route definitions give `405` + `Allow` for free.
- [x] `routes/health.js`: replace `console.error` with the logger. Stop returning the error message in the 500 body.

Phase 2 findings:

- **Router 405s and fall-through.** When a URL matches but its method does not, the Remix router answers `405` with `Allow` itself; it never reaches the fallback. But when a _less specific_ route handles the method, the router uses that one: `GET …/abandoned-cart-sequences/run` (POST only) went to `…/abandoned-cart-sequences/:id` as `id: 'run'`, and `PATCH /subscriptions/plans` to `/subscriptions/plans/:id`. `mapController` in `app/router.js` therefore registers a `405` route for every method a pattern lacks, behind the group middleware (so rate limit and API key still come first). It skips HEAD when GET exists (GET serves HEAD, and an equally specific HEAD route would win) and ANY leaves. Same-pattern ties go to the first registered route, so the guards come after the real leaves.
- **Moves kept the contract with a temporary shim.** React Router answered GET on an action-only route with `400 {"message": "Unexpected Server Error"}` and a wrong mutation with `405` (JSON, no `Allow`). A temporary middleware rewrote the router's `405` to match until the cleanup commit, which re-recorded 14 contracts (`405` text/plain with `Allow`). Not reproduced: `OPTIONS` (React Router ran the loader; now `405`), media's `METHOD_NOT_ALLOWED` code, and set-locale/set-currency answering `500` to PUT (now `405`).
- **A thrown `Response` is a 500 in Remix.** React Router middleware and loaders could `throw Response`; in Remix the error middleware turns it into a 500. `adminApiKeyMiddleware`, `requireAdminApiScope` (now action middleware, `requireAdminApiScope(scope)`) and the auth middlewares return their responses.
- **`:param` stops at `.`.** Menu handles are free-form, so `menus/*handle` is a wildcard; `scripts/lib/route-patterns.mjs` lists it as `:handle` for the contract.
- **Group middleware lives in `_layout.js`** next to a `controllers` list of `[node, controller]` pairs; the setup routes under `/api/admin/v1/setup*` are mapped on their own (no API key), as React Router had them outside the layout.
- **Bad catalog params clamp instead of answering 400.** The Phase 0 table suggested 400; every other list endpoint clamps through `parseListPagination`, and the public parser already meant to, so it clamps. `/api/v1/search` had the same bug.
- **Setup without a token after onboarding** now answers 401 because, without `SETUP_TOKEN`, the route is only open while onboarding is available (docs/api.md). With a valid token it still answers 409.
- **The socket address works for every rate-limited URL**, since all of them are Remix routes now and see the `Request` that `server.js` tagged. The auth middlewares (`adminAuthMiddleware`, `customerAuthMiddleware`) have no route users yet; React Router layouts call `authenticate()` / `getCustomerSession()`.
- **The Remix CLI cannot check a JavaScript app** (`remix routes` / `doctor` read only `app/routes.ts`), see the layout decision.

### Phase 3: Rendering foundation and emails

- [x] `Document`, `render()`, the error page, `NotFoundPage` fallback, the i18n/currency/color-mode component context, and island conventions.
- [x] The UI kit (§2.4): generated icons (from [`spikes/remix-v3/admin-shell/generate-icons.mjs`](https://github.com/bermooda/bermooda/blob/bddf40db844b6f76469f08edfe75bd77ed509658/spikes/remix-v3/admin-shell/generate-icons.mjs)), `cx`, native-`<dialog>` Dialog, and Menu, Toast, Popover, Combobox, Tabs wrappers over `@remix-run/ui`. Also the `data-focus:`/`data-active:` class-variant codemod, the sortable list, and the form islands. Each primitive gets a fixture page in dev and visual tests. **Include an editor form fixture** (inputs, validation errors, pending state, locale tabs), which Spike C did not cover.
- [x] Emails: port the 25 `@react-email` templates and components to `remix/component` + `renderToString`. Keep the markup and inline styles. Snapshot the rendered HTML of every template before and after and diff it, since email clients are unforgiving. This step is independent and can run in parallel with Phase 2.
- [x] Runtime theme and plugin discovery (§3, §4). It replaces `import.meta.glob` for server-side discovery. The React side keeps its globs until Phase 4. `#/core/extensions/discovery.server` (`listExtensions`, `readJsonCatalogs`) lists `app/themes/*/` and `app/plugins/*/` with `fs`, reads `package.json`, and `import()`s modules on demand; `registerBuiltins()` starts discovery and `whenReady()` waits for it.

Cleanup (§1.2):

- [x] Replace the 8 `import.meta.glob` call sites with one runtime discovery module for themes, plugins, and i18n catalogs. Merge the three parallel plugin route registries (`admin-routes.js`, `storefront-routes.js`, `registry.server.js`) into one, and drop the `*.client.js` naming workaround. The registry is `#/core/plugins/routes`; the Node loader's glob shim (`import-glob.mjs`) is gone.
- [x] Emails: merge duplicated layout and footer markup across the 25 templates while porting. Diff the rendered HTML snapshots to prove nothing changed.
- [x] Add `with { type: 'json' }` to the remaining JSON imports.

Phase 3 findings:

- **Remix UI lives in `app/ui/`, not `app/components/ui/`.** The JSX runtime is chosen per folder by the nearest `tsconfig.json` (`"jsxImportSource": "remix/component"`, plus `"allowJs": true` or Vitest renders nothing), and `app/components/ui/` still holds React files. `app/ui/tsconfig.json` also maps `#/*` (`baseUrl` + `paths`): the asset server resolves the alias only through tsconfig paths, so browser modules can import the kit as `#/ui/public/…`. A `#/core/*` import from `public/` is refused, as it should be.
- **Assets are served at `/_assets`, not `/assets`**, which the Vite build owns until Phase 6. The asset server (`app/assets.server.js`) serves `app/**/public/**`, the `remix` and `@remix-run/ui` packages and the stylesheet, and denies `*.server.*`, tests and (in production) `app/ui/fixtures/**`.
- **The stylesheet of Remix pages is built by the Tailwind CLI** (`npm run build:css`, run by `build` and watched by `dev:server`) into `build/styles/app.css` and served through an asset-server mount.
- **An island inside another island's props loses its behavior.** Server markup passed to an island (`children`, `panels`) is serialized as plain elements; a nested `clientEntry` becomes its bare markup, and its `on()` mixins break hydration. `FetcherForm` therefore renders its own `PendingButton`, and the `ui:pending` event it used is gone.
- **The variant mapping is `data-focus:` → `data-[highlighted=true]:`, not `data-highlighted:`.** Listbox and combobox options always set `data-highlighted="true"` or `"false"` (menu items set `"true"` or nothing), so the bare attribute variant matches every option. `scripts/codemods/headless-variants.mjs` applies the mapping (also `selected`, `disabled`, `checked`, `hover`, and the `group-`/`peer-` forms) and reports Transition variants it cannot map.
- **`@remix-run/ui` 0.14 behavior to know:** menu Enter dispatches a select event without clicking, so `MenuItem` follows its `href` on select; arrow keys do not wrap in menus, and focus returns to the menu button a moment after a selection; the combobox starts its input text at the raw `defaultValue` (the kit shows the label) and filters by prefix of the label or `searchValue`, not by substring like the React admin comboboxes.
- **The React admin renders no toasts:** `useToaster` and `sonner` are installed but no `<Toaster>` is mounted. The kit's `Toaster` is new UI, not a port.
- **`ButtonSubmit` needs `useNavigation`**, so the editor form's React reference uses `Button` + `Spinner`. `npm run visual:ui -- fidelity` renders that reference from the admin components into the same document and finds no differing pixels (desktop and mobile, light and dark, default, errors, pending and a second locale).
- **Emails:** the canonical-tree snapshots did not change; the raw HTML differs only in `<img/>` self-closing, lowercase `cellpadding` and React's comment markers. Merging the layout and footer left the HTML byte-identical.
- **Runtime discovery and the glob/registry cleanup shipped in a second Phase 3 PR.** Findings from it:
- **Discovery is async, `server.js` is not.** `discoverThemes()` and `discoverPlugins()` return promises. `registerBuiltins()` stays synchronous and starts them; `whenReady()` chains `initializeAsync` after them, so persisted plugins are enabled after discovery and a discovery error (duplicate slug, missing `package.json`, a module that throws on import) rejects `whenReady()` and stops startup as before. Scripts that read the registries must `await whenReady()` or the discover functions.
- **The engine check now runs before the import.** The glob imported every extension, then skipped incompatible ones. Discovery reads `package.json` first, so an incompatible extension loads no code, and route modules load only for registered plugins. Phase 4's contract-1 soft-skip uses the same path, which matters because React modules would not load next to Remix ones.
- **The glob call sites were 12 calls in 7 modules**, not 8. Three remain, all browser-only behind `import.meta.env.SSR`: the lazy theme chunks in `storefront-components` (Phase 4) and the `routes.client.js` glob in `#/core/plugins/routes` (until the dispatchers move). The Node loader still turns `import.meta.env` flags into literals, so Node never evaluates them; its `import.meta.glob` rewrite and `import-glob.mjs` are deleted. The browser pairing helpers moved from `#/core/extensions/discovery` to `#/core/extensions/glob`.
- **One plugin route registry, two fillers.** Server discovery registers each `<surface>/routes/index.server.js` descriptor with the `Component` of the same path from `routes.client.js`; the browser registers `routes.client.js` from the glob, because the React dispatchers hydrate the page. So a `Component` in `index.server.js` stays ignored and client-only paths stay unserved until the dispatchers move to Remix (then §4's "the dispatcher accepts `Component` on the server descriptor" applies). The dispatchers resolve once, from the one module, for loader, action and render. A fixture plugin with admin and storefront pages rendered, hydrated and received `:param` values through a production build.
- **Message catalogs are read with `fs`.** `remix/node-hmr` tracks only ES modules (its load hook skips `format: 'json'`), so JSON catalogs never restarted the dev server, with the glob or without it. `readJsonCatalogs` returns a null-prototype object, since lookups use the request locale as the key.
- **A module that reads files at import time breaks whole-module `fs` mocks.** `app/core/i18n/index.test.server.js` mocks `fs` for the theme and plugin overlays; it now mocks `#/core/extensions/discovery.server` for the core catalogs.
- **Gates:** `contract:verify` 124/124 on a fresh database. Admin visual baseline (`master`) and candidate (this branch), captured against the same database in one run: 267/268 identical. `mobile-light/inventory.png` differed by 0.216 % in the header row of the horizontally scrolling table, with the same text in both. Two more captures of the inventory pages from both servers (`--only inventory`, all viewports and modes) differed by 0 px, so it was run-to-run noise. Phase 0 saw none; if it comes back, look at the scroll position of that table on mobile.

### Phase 4: Storefront and theme contract v2 (`feat`, next 0.x minor; no breaking marker, see §1.1)

**PR split (2026-12-07).** Themes are all-or-nothing, so the storefront move, contract enforcement, server-side slot blocks, the `/apps` dispatcher and the `theme-default` port land together (PR 3 + 3′). Everything that can ship without them goes first:

1. `bermooda`: the `bermooda.contract` field (read, not enforced), discovery records the themes it skips, the admin "incompatible theme" notice, and the `@bermooda/plugin-resend` compatibility test.
2. `bermooda`: storefront loader and action bodies (and the `_layout` loader) move into `app/core/storefront` functions that the React route modules call. A pure move, so PR 3 becomes mostly a view swap.
3. `bermooda`: storefront routes on Remix, theme SDK, contract-1 soft-skip, server-rendered `SlotBlocks`, the `/apps` dispatcher, the `browserPackages` asset allowlist, deletion of the lazy theme chunks and storefront globs, and the Phase 4 docs.
   3′. `theme-default`: the port, `"contract": 2`, `engine` `>=0.N.0` (N from the pending release-please version at merge time), released in lockstep.
4. `cli`: `bermooda update` and `theme add` warn about contract-1 themes and UI plugins; README documents `bermooda.contract`. Backward compatible; merges before or with PR 3.

Progress: PR 1 merged (#255, with theme-default #10). PR 2 (#256) moved every storefront loader and action except the `/apps` dispatcher into page functions in `app/core/storefront/` (`layout`, `home`, `catalog`, `product`, `content`, `cart`, `checkout`, `account-auth`, `account`). They take `{ request, params }` (plus `headers` where they set cookies) and return page data or a `Response`, so PR 3's handlers can call them unchanged. PR 3 (#257, with theme-default #11) and PR 4 (cli #31) merged: the storefront runs on Remix, and React Router serves only `/admin` (`FALLBACK_PATTERNS` in `app/router.js`).

- [x] Move all storefront routes at once: home, catalog, search, cart, checkout, thank-you, account (public and protected), CMS pages, and the `/apps/:pluginId/*` dispatcher. Layout loaders become middleware.
- [x] Theme SDK (`#/core/storefront/sdk`). `getStorefrontComponent` becomes a synchronous server lookup.
- [x] `bermooda/theme-default`: port all 32 components. Use islands for the cart, checkout steps, Stripe payment element, account address editor, catalog filters, and locale/currency switchers. Set `bermooda.contract: 2` and bump `engine` to `>=0.N.0`. Release in lockstep with this phase (as a `feat`, not `feat!`).
- [x] Slot blocks render on the server. The plugin storefront dispatcher keeps the descriptor shape (§4).
- [x] Update `docs/themes.md` and `docs/plugins.md` (contract v2 sections, the `bermooda.contract` field, plus a short "porting a React theme or plugin" guide), and add the Phase 4 section to `docs/upgrading/remix-v3.md`. Add the admin "incompatible theme" notice.
  - [x] The `bermooda.contract` field (PR 1): parsed into every theme and plugin manifest as `contract` (`1` when missing, only `1` or `2` accepted), documented in both docs, Phase 4 section started in `docs/upgrading/remix-v3.md`. Not enforced yet.
  - [x] Admin "incompatible theme" notice (PR 1): theme discovery records what it skips (`listSkippedThemes()`), and Admin → Themes lists them with the reason.
  - [x] Contract v2 sections and the porting guide (PR 3).
- [x] A test loads `@bermooda/plugin-resend` under the Node loader and runtime discovery, enables it the admin's way and from the persisted setting, and calls its provider (`app/core/plugins/plugin-resend.test.server.js`).
- [ ] Storefront end-to-end checks (all but Stripe pass on PR 3, see findings): browse, add to cart, currency switch, checkout with Stripe test mode and manual payment, register, login, reset password, return request, wishlist, and a plugin `/apps` page with a slot block.

Cleanup (§1.2):

- [x] Delete the lazy theme-chunk machinery in `#/core/themes/storefront-components` (`use()`, `LOADERS`, browser globs). Lookup becomes a plain server-side map.
- [x] Stop passing component references through loader data for slot blocks. `SlotBlocks` resolves them on the server.
- [x] `theme-default`: delete the unused `routes.js` (`routeComponents` is not imported anywhere), and drop `@stripe/react-stripe-js` and `clsx`.

Phase 4 findings:

- **The Phase 1 `"type": "module"` fixes of `plugin-resend` and `theme-default` were never released.** npm has `@bermooda/plugin-resend@0.2.0` and `@bermooda/theme-default@0.2.1`, both without the field, and their release-please PRs (plugin-resend #6 → 0.2.1, theme-default #9 → 0.2.2) are open. A shop that installs either from npm on bermooda ≥ 0.13 stops at startup with the loader's "must set type: module" error. The compatibility test therefore pins `plugin-resend` to the fixed `main` commit (codeload tarball); switch it to `0.2.1` from npm once that is published.
- **The admin cannot render contract-2 plugin UI until Phase 5.** A contract-2 plugin's admin pages and admin slot blocks are `remix/component`, but the admin dispatcher and admin pages stay React until their Phase 5 group. Plan for PR 3: render them on the server into the React admin as static HTML (no islands) until then. No first-party plugin has UI today.
- **Blocks are declared in the manifest, not discovered from folders**, so "a plugin with UI" cannot be fully decided before import. PR 3 checks the files first (`admin/` or `storefront/` routes, `blocks/`) to skip most contract-1 UI plugins without loading them, and `manifest.blocks` after import for the rest.
- **The first storefront end-to-end run found four bugs that were already on `master`** (the same steps failed against a `master` server on the same database), and two of them broke every shopper:
  - Customer sign-up and sign-in answered `500`: the customer Better Auth instance looked up `userId`, but the customer tables name the owner `customerId`. Fixed in PR 1 (field mapping for the session and account models).
  - No storefront order could be placed: the single-page checkout saves sessions at step `checkout`, but `placeOrder` still required the old multi-step `review` step (`CHECKOUT_SESSION_NOT_AT_REVIEW`). Its unit tests built sessions at `review`, so they could not catch it. Fixed in PR 1; the test fixture now uses `CHECKOUT_STEP`.
  - theme-default's forgot-password form called better-auth's removed `forgetPassword` (`404`), and its locale and currency switchers posted with a React Router fetcher to `/api/set-*`, whose Remix handlers (Phase 2) do not answer single-fetch `.data` requests. Fixed in theme-default (`requestPasswordReset`; plain forms), released with its next patch.
- **Plugin slot blocks disappear on hydration** (React error #418), also on `master`: `getPluginBlocksForSlot` puts component functions into loader data, the server renders them, and the client receives nothing to render. PR 3 fixes this by rendering slot blocks on the server; until then the storefront check for a slot block passes in the server HTML only.
- **`handleError` returns React Router's `data()`**, not a `Response`. The moved cart, checkout and account actions return it, which React Router accepts. PR 3 must turn it into the re-rendered page with status 400 (the plan's mapping for validation errors) before Remix handlers return it.
- **The `/apps` dispatcher stayed in its route module in PR 2.** A plugin action may return its own error `Response`, and the PR 2 adapter would have started throwing it. PR 3 rewrites the dispatcher anyway.
- **PR 3 (storefront on Remix) results.** Storefront pages are `storefrontPage(name, { load, action })` controllers (`#/ui/storefront/page.server`) over the PR 2 page functions; the storefront and account layouts are middleware; `createAppRouter` gained a `notFound` option (the theme 404). HTTP contracts 124/124 unchanged, admin visuals 268/268 within 0.1 %, storefront end-to-end 17 of 18 steps (all but Stripe, blocked on keys). The checkout island re-quotes shipping by re-posting the form (`intent=update`), as React's fetcher did.
- **`allowPackages` cannot serve an extension's own copy of a package.** The asset server resolves `allowPackages` names from the shop root only (and refuses to start when one is missing), while a theme island's bare import resolves to the theme's nested `node_modules`. `#/assets.server` therefore puts a declared browser package in `allowPackages` when it resolves from the shop and otherwise allows its folder (and its dependencies') through `allowFiles`, as an escaped `…/**` glob: `@` in a scoped package path counts as glob syntax, so a plain directory path would not match its files. The import map scope comes from the island's own `getScriptEntry`, which the render middleware merges into the page.
- **Bugs found by the port, fixed in PR 3:** order pages read cart field names (`titleSnapshot`, `priceCentsSnapshot`) and `shippingAddressSnapshot`, so the thank-you and order detail pages showed blank titles, `$NaN` and no address (`parseShippingAddressSnapshot` now reads `shippingAddressJson`); the cart page never showed action errors; sign-out never cleared the browser cookie.
- **Known gaps carried to later work:** the cart's currency-mismatch notice can never show (`loadCartPage` passes the cart's own currency); category facets show category ids instead of names; the price filter needs JavaScript (the server only reads cents); `/apps` status pages (unknown or disabled plugin, no matching route) answer 200, as before.
- **Stripe test mode cannot be checked in the agent container**: it needs a `pk_test_` publishable key and a secret key for `api.stripe.com`. Run that check with test keys before merging PR 3, which ports the Stripe payment element.

### Phase 5: Admin, one nav group at a time (design frozen)

Port order (simplest first, so the UI kit matures before the hard screens):

1. Auth pages (login, 2FA, forgot/reset password, logout) and the admin shell (`_layout`, command palette, color mode)
2. Dashboard, audit log, reports, read-only lists
3. CRUD lists and editors: customers, groups, companies, categories, collections, pages, menus, discounts, gift cards, price lists, channels, API settings, webhooks, settings, users, themes, plugins (plus the plugin admin dispatcher)
4. Orders (detail, fulfillment, refunds), returns, shipments, quotes, subscriptions, inventory
5. Product editor (sortable media and variants), marketing (campaigns, segments, sequences), import, POS

**PR split (2026-12-07).** One PR per nav group; the big groups split further. Each PR moves its URLs from the React Router config to the Remix map and keeps the React modules of the other groups working. Until the last group moves, authenticated pages that are still React render inside the React `_layout.jsx`, and the Remix ones inside the Remix shell (both from the same nav config, so they look the same).

1. **5.1 Auth pages:** `/admin` (sign-in and onboarding), `/admin/login`, `/admin/forgot-password`, `/admin/reset-password`, `/admin/verify-2fa`, `/admin/logout`, with the public admin middleware (admin locale) and `AuthLayout`, alerts, logo and the OTP island in `app/ui/admin/`.
2. **5.2 Admin shell:** the authenticated `_layout` as middleware (`adminAuthMiddleware`, locale, nav, plugin nav entries) and the Remix shell: sidebar, mobile drawer on native `<dialog>` (fixes the drawer stacking bug), user menu, command palette and color-mode islands, `renderAdminPage`. Its first page is `/admin/security` (the user menu's account page).
3. **5.3 Dashboard and read-only pages:** dashboard (with its admin slot blocks as Remix components), audit log, reports (index, export, schedules/new), reviews, back-in-stock, wishlists.
4. **5.4 CRUD lists and editors**, in four PRs:
   - 5.4a customers (incl. search), customer groups, companies, price lists, gift cards, discounts;
   - 5.4b categories, collections, pages, menus, channels;
   - 5.4c settings, users, API settings (keys, webhooks), loyalty;
   - 5.4d themes, plugins and the plugin admin dispatcher: contract-2 plugin admin pages and admin slot blocks render as Remix components (islands work) and plugin admin pages get `actionData`.
5. **5.5 Order operations**, in two PRs: 5.5a orders (list, detail, documents), returns, shipment documents; 5.5b quotes, subscriptions, inventory.
6. **5.6 The hard screens**, in two PRs: 5.6a products (list, new, editor with sortable media and variants, merchandising); 5.6b marketing (index, segments, campaigns, sequences), import, POS. The last one deletes the React `_layout.jsx` and the `/admin` entries of `FALLBACK_PATTERNS`.

Progress: 5.1 merged (#258), 5.2 merged (#259). 5.3 merged (#261). 5.4a merged (#262). 5.4b merged (#263). 5.4c merged (#264). 5.4d merged (#265). 5.5a merged (#266). 5.5b merged (#267). 5.6a merged (#268). 5.6b merged (#269).

Each group PR:

- [ ] Keeps markup and class strings verbatim. `className` works in `remix/component`, so class strings copy unchanged.
- [ ] Passes the visual baseline diff (light and dark, desktop and mobile; baseline and candidate captured in the same job) and keyboard and focus behavior checks on menus, dialogs, and comboboxes. Diffs that fix existing bugs (e.g. the React drawer's sticky-header stacking) get an explicit reviewer sign-off.
- [ ] Removes its entries from the React Router `app/routes.js` and adds them to the Remix map.

Cleanup (§1.2):

- [ ] Replace per-row `onClick`/`onKeyDown` navigation on `tr[role="link"]` (dashboard, orders, customers, companies, quotes, …) with one delegated handler plus a real link in each row. Same visuals, better accessibility (Spike C pattern). (5.3: the dashboard's recent orders use `data-href` and the delegated handler in `#/ui/public/entry`. 5.4a: also customers, customer groups, companies, price lists and discounts. 5.4b: collections, pages and channels.)
- [ ] Fix the mobile-drawer stacking bug (sticky table header painted above the backdrop) by using the native `<dialog>`. Sign off its visual diff. (5.2: the drawer is a native `<dialog>`. 5.3: on `/admin/audit-log`, scrolled, on a phone, `master` paints the sticky table header above the drawer's backdrop and the Remix drawer does not; the before/after screenshot is in the 5.3 PR for sign-off.)
- [x] Replace `console.error` in `routes/admin/reset-password.jsx` with proper error handling (5.1: `handleError`; an unknown token is a user error, not an alert).
- [ ] Merge the editor components' repeated form/pending/error patterns into the shared form islands. (5.4a: the six ported editors share `EditorActions` (Cancel + `PendingButton` bar), `BackLink`, `NewLink` and the `ErrorAlert`/`SuccessAlert` islands. 5.4b: the category, collection, page and channel editors too. 5.4c: the alerts render a hidden placeholder without a message, so they are rendered unconditionally.)
- [ ] Decide the rate limit of signed-in admin pages. `adminAuthMiddleware` applies the `auth` policy (20 requests a minute per IP and path, meant for sign-in) to every Remix admin page; the React layouts did not rate limit. Staff behind one IP, or repeated saves on `/admin/settings`, get a `429` JSON response. Probably a separate, higher `admin` policy (5.4c finding).

Phase 5 findings:

- **5.1 (auth pages).** Sign-in posts to `/admin` and signs in on the server (`adminAuth.api.signInEmail` with `asResponse`, cookies passed on; `twoFactorRedirect` goes to `/admin/verify-2fa`), so it works without JavaScript. The 2FA page is an island (`Verify2faForm`) that calls `/admin/auth/two-factor/send-otp` and `verify-otp` like the React auth client did. Gates: lint, 178 test files / 1792 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 % (the auth pages are not in it). A separate capture of the auth pages (10 states × light/dark × desktop/mobile, master vs branch): 36/40 identical; the 4 others are the failed-sign-in state, where the password field is now empty after the server round trip. Keyboard: the first digit is focused on load, letters are rejected, digits advance, arrows and Backspace move, a pasted code fills all six, the resend cooldown counts down; same on `master`.
- **The asset server serves every `public/` folder under `app/`**, so `app/routes/admin/public/_layout.jsx` (React) was downloadable source. Route groups must not live in a folder named `public`; the public admin group is `app/routes/admin/_public-layout.js`.
- **A client navigation does not render a 5xx page**: `defaultResolveFrame` rejects any `5xx` response ("Failed to resolve frame: 500") and the page stays as it was. Pages that re-render a form with an error use `4xx` (`handleError`'s default 400), even for unexpected errors.
- **React Router cannot navigate to a URL that moved to Remix.** Its client navigation (a `<Link>`, or a loader's redirect during one) asks `/__manifest` for the route, finds none and renders its own 404. Links from React admin code to moved URLs need `reloadDocument`, and redirects `redirectDocument` (`X-Remix-Reload-Document`), as `authenticate()` now does. Check this for every moved group: the React shell's nav links (`NavLink` in `_layout.jsx`, the command palette) point at pages that move.
- **Enhanced navigation resets focus** after it commits, which undid the 2FA page's focus on the first digit after the sign-in redirect. The sign-in form sets `data-rmx-reset-focus="manual"`.
- **Two bugs that are already on `master` break admin 2FA sign-in** (same steps fail against a `master` server on the same database). Not fixed in 5.1; they need a Prisma migration:
  - better-auth 1.6's two-factor plugin writes `failedVerificationCount` and `lockedUntil` on `TwoFactor`, which the Prisma model lacks, so `verify-otp` answers 500 for any code once a `TwoFactor` row exists.
  - `Verification.value` is `@unique`, but better-auth stores the user id as the value of both a password reset token and the two-factor sign-in cookie. An admin with an unused reset link who signs in with 2FA gets a 500 (`Unique constraint failed on the fields: (value)`).
  - (Found in 5.2.) **Enabling 2FA fails and locks the admin out**: `TwoFactor` also lacks `verified`, so `twoFactor.create()` throws after better-auth has set `User.twoFactorEnabled`; the next sign-in asks for a code that can never verify. Same on `master` ("Could not enable two-factor authentication.").
- **5.2 (shell).** The Remix shell (`app/ui/admin/shell.jsx`, `renderAdminPage`, `adminMiddleware`) renders the same chrome from the same nav config; the nav config names its icons (`icon: 'CubeIcon'`) so both shells can use it. Islands: `SidebarContent` (group expansion, scrolled-header hairline, user menu with color mode), `MobileSidebar` (native `<dialog>`), `OpenSidebarButton`, `CommandPalette` (kit `Dialog`); they talk through window events (`admin:command-palette`, `admin:sidebar-open`/`-close`, `admin:color-mode`). `/admin/security` is the first page in it, with server form actions instead of the browser auth client (deleted). Gates: lint, 179 test files / 1800 tests, build, extension smoke build, `contract:verify` 124/124, `visual:admin` 272/272 within 0.10 % (incl. `/admin/security`). Shell states captured separately on `/admin/security`, master vs branch: expanded group and command palette (desktop and mobile, with a query and a highlighted item) 0 px; user menu open ~2,000 px and mobile drawer ~13,000–15,000 px, all of them 1–3 color levels except 13 px of antialiasing on the drawer's icons (the top layer and the popover composite differently); invisible. Keyboard: user menu opens with Enter, arrows move the highlight, Escape closes and returns focus to the button; Ctrl/⌘+K opens the palette with focus in the search field, arrows and Enter navigate, Escape closes; the drawer traps Tab, closes on Escape, and a link inside it closes it and navigates.
- **Links from Remix pages to pages React still serves need `data-rmx-document`**: `run()` turns every same-origin link into a client navigation, which would render the React page's HTML without its scripts. `adminLinkProps(href)` / `isRemixAdminPath(href)` (`#/ui/admin/remix-paths`) decide from the Remix route map; the shell passes the islands the list. The other direction is the 5.1 finding (`reloadDocument`). Each group PR moves both automatically, as long as links go through these helpers and the nav config.
- **Escape in a non-empty `type="search"` field clears it and does not cancel a `<dialog>`**; the palette closes on Escape itself, as Headless UI's dialog did.
- **The mobile drawer stacking bug** (a sticky table header painted above the backdrop) cannot happen with the native `<dialog>` (top layer). No page in the Remix shell has a sticky header yet, so there is nothing to sign off in 5.2; check it with 5.3's lists.
- **`npm run icons:generate` drops icons the default theme uses**: it collects names from `@heroicons/react` imports, and theme-default now imports the kit (`#/ui/public/icons/*`). The generated files were left as they are; the generator should also collect kit imports before it is run again.
- **5.3 (dashboard and read-only pages).** `/admin/dashboard`, `/admin/audit-log`, `/admin/reports` (+ `export`, `schedules/new`), `/admin/reviews`, `/admin/back-in-stock` and `/admin/wishlists` are Remix pages. The shared list components are ported to `app/ui/admin/` (table, card, stat, badge + `OrderStatusBadge`, empty state, toolbar, pagination, filter pills, search field, breadcrumbs, date formats); later groups reuse them. Gates: lint, 182 test files / 1831 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database (after re-recording one contract, below), `visual:admin` 272/272 within 0.10 %: 271 at 0 px, and `mobile-light/reviews.png` at 2 px, reproducible, in the mobile top bar's logo row (1–9 color levels of antialiasing). Playwright: sign-in lands on the Remix dashboard; Enter and click on a recent-order row, "View all orders" and the Remix command palette open React pages with their scripts; the React shell's nav links, logo and command palette open the moved pages; filters, search (keeping the status), status pills, approve, the scheduled export form and the CSV download work; the drawer opens as a `<dialog>` and closes on Escape; no console errors.
- **Paging and filter pills need no JavaScript.** `Pagination` is a GET form whose Previous/Next buttons submit `page` and carry the list's other parameters as hidden fields (React: `setSearchParams`); `FilterPills` options are links built on the server (`filterHref`). Same pixels: the buttons are the same buttons, and a link is blockified like a button inside the pills' flex row.
- **Row actions redirect back to the list URL they posted to** (`redirectToList`, filters and page kept). The React actions returned `{ error }` that the pages never showed; the handlers re-render the list with `400` instead, still without a message. Showing those errors is a possible follow-up.
- **`dashboard.widgets` blocks render as components**, so their islands work. One plugin still cannot break the page: `getAdminSlotBlockComponents` renders each block to a string first and leaves out blocks that throw or render nothing (`remix/component` has no error boundaries). Each block keeps the React admin's `display: contents` wrapper, which also keeps the `space-y-8` spacing identical.
- **React needs its own list of the Remix admin pages.** React modules must not import `remix/*`, and `#/routes` does; `REMIX_ADMIN_PAGES` (`#/components/admin/nav-config/remix-pages`) is a plain list the React shell's nav links (`reloadDocument`) and command palette (`window.location.assign`) read, with a test that keeps it equal to the route map. `isRemixAdminPath` matches `:param` patterns now, ready for detail pages.
- **`data-hydrated` only marks document loads**: a client navigation replaces `<html>` and its attributes, so after the sign-in redirect (now Remix to Remix) the flag is gone. Checks that wait for it after a client navigation should wait for the network instead.
- **CSV export links carry `data-rmx-document`**, or `run()` would fetch the download as a frame.
- **`contract:verify` failed on `master`** (123/124): #260 added `Customer.image`, so `GET /api/admin/v1/customers/:id` returns `image: null`, without a re-recorded snapshot. Re-recorded from a fresh database in its own commit.
- **5.4a (customers and pricing).** `/admin/customers` (+ `new`, `search`, `:id`), `/admin/customer-groups`, `/admin/companies`, `/admin/price-lists` (each + `new`, `:id`), `/admin/gift-cards` (+ `new`) and `/admin/discounts` (+ `new`, `:id`) are Remix pages; the React editors and the React combobox are deleted. Gates: lint, 179 test files / 1847 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 %: 266 at 0 px, 6 at 52–73 px (below). Playwright, 43 checks: the React shell's nav links and command palette open the moved pages; row click and Enter; profile save; the JSON export downloads and the page stays; erase asks `confirm()`; customer → React order page; the member picker (typing searches, `aria-expanded`, arrows move `aria-activedescendant`, Enter picks, Escape restores the pick, the chevron opens the list, an outside click closes it, added members drop out of the results); the discount type switches the value label, placeholder, currency field and header badge; create, save, toggle and delete (after `confirm()`); the gift card amount step follows the currency; a price list entry is saved; a duplicate email shows its error; no console errors.
- **The 6 visual diffs are text-node merging, not a design change.** React renders `{title}{' '}·{' '}{…}` and `+{price}` as several text nodes and Remix as one run, so glyph positions shift by a subpixel (customer detail on mobile, VIP price list). The HTML text is identical.
- **The member picker is a custom ARIA combobox island** (`CustomerPicker`). `@remix-run/ui/combobox` filters the options it has and closes when nothing matches, so it cannot show server results with "Searching…" and "No customers" rows. It keeps Headless UI's behavior: focus or click on the input only preloads the results, while typing, ArrowDown or the chevron button opens the list, and closing restores the picked label.
- **Island props are serialized into the page, and `unsafeHTML` does not survive that.** The icons rendered their paths with `innerHTML={unsafeHTML(body)}`, so an icon passed to an island (the discount list's delete button) threw "Invalid innerHTML prop" when it hydrated. `createIcon` now renders the paths as `<path>` elements (same markup, checked against `@heroicons/react` for every icon), so icons can be island children and sortable rows.
- **`confirm()` before destructive actions is kept** with a small `ConfirmButton` island; without JavaScript the form submits directly, as the React buttons' `onClick` did.
- **Downloads posted from a form need `data-rmx-document` on the form** (the customer data export), like the CSV links in 5.3, or `run()` would treat the JSON response as a frame.
- **Unexpected errors in the editors go through `handleError`** and re-render the form with its `400`; known errors (duplicate email or code, validation) keep their messages.
- **5.4b (catalog structure and content).** `/admin/categories`, `/admin/collections`, `/admin/pages` (each + `new`, `:id`), `/admin/menus` and `/admin/channels` (+ `new`, `:id`) are Remix pages; the React editors are deleted. Gates: lint, 179 test files / 1872 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 %: 271 at 0 px, `mobile-light/categories.png` at 2 px (antialiasing). Playwright, 63 checks: the React shell's nav links open the moved pages; the category tree reorders by keyboard (Space picks up and is announced, arrows move among siblings, focus stays on the grip, Escape restores, the drop is saved and survives a reload) and by pointer drag; delete asks `confirm()` (dismiss keeps, accept deletes); locale tabs show one panel and mark the tab selected; the collection type switches the section (product picker or rules), its title and the header badge; rules are added, removed and saved; a collection row opens its editor; a page posts one locale at a time (hidden locales disabled) and stays on the saved locale; status pills filter; the footer menu pill; menu items are added, reordered by keyboard with their values, saved with `openInNew`, removed; channels are created, opened with Enter and saved; a duplicate handle shows its error; no console errors.
- **Sortable pointer drags never ended** (the UI kit's `SortableList` too, since it was added): moving the dragged row moves its grip in the DOM, which ends the grip's pointer capture, so its `pointermove`/`pointerup` listeners stopped firing, the row stayed half transparent and nothing was saved. `createSortable` (`#/ui/public/sortable`, now shared by `SortableList`, the category tree and the menu items) listens on the document, matched by pointer id.
- **Islands can drive server-rendered fields.** `LocaleTabs` toggles `hidden` (and, for the page editor's `exclusive` locales, `disabled`) on the `[data-locale-panel]` panels of its form, so the fields stay server-rendered. The category tree posts its new order through a hidden form (`requestSubmit()`), so `run()` handles it like any form post and the tree re-renders from the server. The collection type badge and items section follow `#collectionType` through a document `change` listener, as they share no parent island.
- **A client navigation changes the URL before the new page is in the DOM** (about half a second on the pages list). Checks wait for the content, not for the URL.
- **5.4c (settings, API settings, loyalty).** `/admin/settings` (+ `users/new`), `/admin/api-settings` (+ `keys/new`, `webhooks/new`) and `/admin/loyalty` are Remix pages; the React route modules and editors are deleted. The settings sections are server-rendered `[data-tab-panel]` blocks under a `PanelTabs` island; the action maps its intent to the section (`SECTION_BY_INTENT`), so a save or error re-render opens that section, as React's tab state did. Gates: lint, 181 test files / 1906 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 at 0 px. The baseline script opens only the first tab, so every settings and API tab was captured separately (11 tabs × light/dark × desktop/mobile): 44/44 within 0.10 %, the two mobile API-keys images at 5–7 px (antialiasing). Playwright, 56 checks: the React shell's nav links open the moved pages; tabs show one section and mark the tab selected, Enter on a focused tab switches; sections save and come back on their section with "Saved" (general, SEO, currencies, tax, shipping, address validation); the currency table disables the default radio of a disabled currency; tax mode switches its help, regions are added and removed; shipping zones are added, saved and removed; the SEO image uploads and is removed; staff are invited, a taken email shows its error, a role change is saved; the admin language switches and back; API keys are created (admin scope by default, the key shown once and the form locked, copy to the clipboard) and revoked after `confirm()` (dismiss keeps, accept revokes); webhooks are created (an empty event list shows its error and keeps the typed URL), toggled and deleted; loyalty settings save; no console errors.
- **Typed values were lost when a form re-rendered with an error** (every Remix admin form since 5.1; the 5.1 sign-in capture's empty password field was this). The re-render adds the `ErrorAlert` before the form; Remix pairs unkeyed siblings by position and tag (`diff-dom.ts`), so the form met a `<div>` and was recreated. The alerts now render an empty hidden `<div>` without a message, and call sites render them unconditionally. Any other element that appears before a form on a re-render does the same: keep its slot, or give the form `data-rmx-key`.
- **`session.user.role` was undefined (on `master` too)**: the admin Better Auth instance did not declare `role`, so `requirePermission` refused every admin and inviting staff or changing a role failed with "Forbidden". It is now an additional user field with `input: false`; the schema guard test accepts enum-typed fields.
- **React's admin language switcher showed a 404 page on `master`**: its fetcher posted to `/api/set-locale`, which Remix serves, so React Router found no route. The Remix page posts a plain form and `/api/set-locale` redirects back.
- **Hidden inputs count for `space-y-*`.** React rendered the API key scopes' hidden inputs after the scope row, which gave the row its bottom margin; the port has no hidden inputs there and sets `mb-2`.
- **The SEO image check needs object storage.** Uploads hit a 403 in the sandbox; the check ran against a local S3 stub (`STORAGE_ENDPOINT`, `STORAGE_PUBLIC_URL`).
- **5.4d (themes, plugins, plugin admin pages).** `/admin/themes`, `/admin/plugins` and `/admin/plugins/:pluginId(/*path)` are Remix pages; the React route modules, the React `PluginSettingsForm` and the React `SortableList` (no users left; `@dnd-kit` is now unused and can go with the Phase 6 dependency removal) are deleted.
  - **The dispatcher** renders a plugin's route `Component` as a Remix component with `{ loaderData, actionData, params }`, so its islands hydrate. A route `action`'s data re-renders the page as `actionData`; a `Response` passes through. Each page is rendered once to HTML first (`renderPluginHtml`) to leave out a component that throws or renders nothing, as `getAdminSlotBlockComponents` does for blocks: the component runs twice per request, the loader once.
  - **Admin slot blocks** were already Remix components on the dashboard (5.3) and the customer page (5.4a). The order and product slots stay static HTML until 5.5a and 5.6a.
  - **Gates:** lint, 178 test files / 1902 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 at 0 px.
  - **Extra captures.** The baseline has no plugin installed, so a scratch contract-2 plugin (settings of every type, an admin page with a loader, an action, an island and a nested `items/:id` route) went into both trees. Its states were captured on `master` and the branch: the block order tab, the plugin page, the nested page, an unknown plugin, and themes, each in light/dark × desktop/mobile. All 24 are within 0.10 %. The plugins and themes pages differ by 39–91 px: React renders `v{version} · {id}` as several text nodes and Remix as one run, so glyphs shift by a subpixel (as in 5.4a).
  - **Playwright, 28 checks:**
    - The React shell's nav links open the moved pages, and the themes page marks the active theme.
    - Enable/disable switches the plugin and its badge and stays on the plugins tab.
    - A keyboard drop on the block order tab saves the order, comes back on that tab and survives a reload.
    - The plugin page renders its component with loader data below the settings form, and its island hydrates.
    - Settings of every type save, and the password is kept but never shown.
    - The browser checks the plugin form's required field. The plugin action's result comes back as `actionData` with fresh loader data, and the island still works.
    - A nested route gets its params without the settings form. Unknown plugins and paths say so. No console errors.
  - **Not checked in a browser:** the default theme has no settings and a second installable theme needs its own dependencies, so "Activate" and the theme settings form are covered by the route tests only.
- **5.5a (orders, returns, documents).** `/admin/orders`, `/admin/orders/:id`, `/admin/returns` and the PDF downloads `/admin/orders/:id/documents` and `/admin/shipments/:id/documents` are Remix routes; the React route modules and the React order/return badges and filter pills (no users left) are deleted.
  - **`order.detail` blocks** render as Remix components (`AdminSlotBlocks`); only `product.editor` blocks are still static HTML (5.6a).
  - **The order list's status select** sits outside any form in React's markup. It now submits a hidden `GET` form by id (`AutoSubmitSelect` `form`), which carries the search, so the markup is unchanged. "All statuses" submits `status=` (React deleted the parameter); the loader reads it as `all`.
  - **Download links need `data-rmx-document`** even when Remix serves them: `adminLinkProps` only adds it for React-served pages, and the PDF routes are Remix routes now.
  - **Router tests used `/admin/orders` as a React URL**; they use `/__manifest`, which falls back until Phase 6.
  - **`createRefund` does not validate the amount** (on `master` too): a refund larger than the order total is created and saved. An empty amount fails in Prisma and shows "Could not create refund.". Not changed here; it belongs with the order domain, not the port.
  - **Gates:** lint, 179 test files / 1915 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 % (271 at 0 px, `mobile-light/returns.png` at 2 px). The baseline only reaches a pending order with no shipments or returns, so after the browser checks the shipped, refunded and noted order, both return states, a pending-payment order, a shipped paid order, the filtered and empty lists and the return filters were captured on `master` and the branch (10 pages × light/dark × desktop/mobile): 40/40 within 0.10 %. The order pages with return cards differ by 37–61 px: `{title} × {quantity}{restocked}` is several React text nodes and one Remix run (as in 5.4a).
  - **Playwright, 32 checks:**
    - The React shell's nav links open the moved pages.
    - The status select keeps the search, the search keeps the status, "All statuses" clears it. A row click opens the order.
    - The invoice and the packing slip download as PDFs and the page stays.
    - A shipment is added with its carrier and tracking and fulfils the lines (the order becomes fulfilled).
    - A refund without an amount shows the error, keeps the typed reason and creates nothing; a refund is then created.
    - Notes save. A status transition applies.
    - The returns pills filter and "All" clears them. Enter on a row opens the order, where the return is approved, received and completed with store credit.
    - No console errors.
- **5.5b (quotes, subscriptions, inventory).** `/admin/quotes`, `/admin/quotes/new`, `/admin/quotes/:id`, `/admin/subscriptions`, `/admin/subscriptions/new`, `/admin/subscriptions/:id`, `/admin/inventory` and `/admin/inventory/new` are Remix routes; the React route modules and `#/components/admin/{quote,subscription-plan,inventory-location}-editor` are deleted.
  - **The React actions showed any error's own message**, so a Prisma or database failure printed its internals on the form, and `/admin/inventory/new` caught nothing: a taken location code crashed into the root error page ("Oops! An unexpected error occurred."). The port first keeps React's behavior, then a separate commit routes the three forms through the new `adminFormErrorMessage` (`#/libs/api/admin-ui/index.server`): a domain error (an UPPER_SNAKE `code`) keeps its message, `P2002` gives the duplicate message, and Prisma, Node, undici and SQLite errors are logged and alerted and show the form's generic message. This is the one pixel change of the group: the taken-code state of the location form, for sign-off.
  - **A refused inventory level shows no message** (React showed none either): an invalid quantity answers `400` with the grid unchanged.
  - **Creating a plan opens it; saving one goes back to the list**, as in React.
  - **The companies list links to the quotes page plainly** now that both are Remix pages.
  - **Gates:** lint, 180 test files / 1935 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 % (264 at 0 px; the logo's antialiasing at 5–7 px on the mobile quote and plan lists, and the quote detail subtitle at 57–59 px, where `{company} · {total}` is two React text nodes and one Remix run). The baseline only reaches the seeded pages, so after the browser checks a draft quote, the inactive plan, the three-location inventory grid and the three form error states (negative quote price, empty plan name, taken location code) were captured on `master` and the branch (8 states × light/dark × desktop/mobile): 28/32 identical or within 0.10 %; the 4 others are the location error state, where `master` shows the root error page.
  - **Playwright, 36 checks:**
    - The React shell's nav links open the moved pages.
    - "Mark sent" on a draft in the list sends it and stays on the list. A row click opens a quote with its title and lines.
    - A negative quote price shows the domain error and keeps the picked company and quantity; a quote is then created, opened and sent.
    - A plan is created and opened, listed, reopened with what was saved; an empty name shows the error and keeps the typed values; the plan is then renamed and deactivated.
    - An inventory level saves; a negative one answers `400` and is not saved.
    - A taken location code shows the duplicate message and keeps the typed name; a location is then created.
    - No console errors.
- **5.6a (products).** `/admin/products`, `/admin/products/new`, `/admin/products/:id` and `/admin/products/:id/merchandising` are Remix routes; the React route modules, `#/components/admin/product-editor` and the React admin components with no users left (`badge`, `empty-state`, `pagination`, `search-field`, `seo-fields`, `slug-field`, `stat`, `table`, `toolbar`) are deleted. `admin/locale-tabs` stays: `scripts/ui-kit-visual.mjs` renders it.
  - **The editor's browser behavior is in islands** in `app/ui/admin/public/`: `AutoSlugField` (the slug follows the title until it is edited), `ProductOptions`, `CategoryPicker` and `ProductMedia`. `slugify` and `SlugField` moved to public folders (`#/ui/public/slugify`, `#/ui/admin/public/slug-field`) so islands can import them.
  - **Media forms render outside the editor form**, since a form cannot nest in server HTML: the upload and delete forms are hidden siblings (`ProductMediaForms`) and the media controls point at them with `form=`. An upload submits on file pick and keeps the typed values.
  - **`product.editor` blocks render as Remix components**, the last slot to move, so `getAdminSlotBlocks`, `getAdminSlotBlocksMap` and `#/components/slot-blocks` (static HTML for the React admin) are removed and the plugin guide no longer mentions static blocks.
  - **React behaviors not ported** (bugs on `master`): the media grid did not show an upload until a reload; switching locale tabs reset typed values; new options kept their `new-` ids after a save; an unknown product answered `500`; a storage failure printed its internals in the media grid. An unknown product now answers the `404` page (its own commit), and an upload failure shows the domain message (`FILE_REQUIRED`, …) or "Upload failed." through the new `isDomainError` (`#/libs/api/admin-ui/index.server`), which `adminFormErrorMessage` now uses (its own commit).
  - **A submit scrolls to the top and focuses the title**, the Remix default for a form navigation (no admin form overrides it); React kept the scroll position, so after "Save product" at the bottom the success or error alert was out of view.
  - **Merchandising: an attribute without a name answers `400` with no message**, as React showed none.
  - **Router tests used `/admin/products` as a React URL**; they use `/admin/marketing` until 5.6b.
  - **Gates:** lint, 179 test files / 1949 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 at 0 px. The baseline reaches only the seeded pages, so after the browser checks a product with an uploaded image, a product with options, the save alert, the taken-slug error on a new product and merchandising with an attribute were captured on `master` and the branch (6 states × light/dark × desktop/mobile). The save and slug-error states differ in scroll position and focus after the submit (above); with those set alike, 23/24 are within 0.10 %. The other is the `mobile-dark` slug-error state at 0.24 %, where the title stays focused. The options and save states differ by 113–163 px: an inventory count changed between the two runs.
  - **Playwright, 39 checks:**
    - The React shell's nav links open the moved pages. The list shows the products, a search filters it, a row click opens a product.
    - The editor focuses the primary title and shows only the primary locale; a locale tab shows its fields and keeps typed values when switching back. A saved slug does not follow the title.
    - Options and values are added and removed in place; a category toggles its highlight.
    - Saving shows "Product saved." with the new title, the new option with real ids, the category and the price; saving again does not duplicate the option; all of it survives a reload.
    - Picking a file uploads it, keeps the typed values and shows no "saved" message; a second upload adds an image, and an image is removed. Publish and unpublish toggle.
    - The new editor focuses the title and has no uploader; the slug follows the title until edited; a taken slug shows the error and keeps the title, option and price; the product is then created and opened with its option and price.
    - A merchandising attribute is added and deleted; related products save.
    - Deleting asks first and goes to the list. An unknown product answers `404`. No console errors.
  - **CI's `Test (Postgres)` job had failed on every `master` push since 5.4c (#264)** with all tests passing: an unhandled `SQLITE_BUSY` from the queue. Importing a module that defines a queue job starts polling, the router tests import the whole app, and vitest's parallel processes all polled CI's one queue file. `app/test-setup.js` now gives each test file an in-memory queue database (fixed in #268).
- **5.6b (marketing, import, POS; the React shell goes).** `/admin/marketing`, `/admin/marketing/segments/new`, `/admin/marketing/campaigns/new`, `/admin/marketing/sequences/new`, `/admin/import` and `/admin/pos` are Remix routes. With them the React admin is gone:
  - The React layout `app/routes/admin/_layout.jsx` is deleted, along with the React marketing editors and the components only the layout used (admin breadcrumbs, command palette and page header, the alert, `use-command-palette`). The React admin primitives the UI kit fidelity check renders (`card`, `form-section`, `form/*`, `locale-tabs`, `ui/button`, `ui/spinner`) stay until Phase 6.
  - **The React Router config is empty**, and `FALLBACK_PATTERNS` keeps only `/__manifest`. Admin URLs no page handles get the same plain 404 page from the Remix router (`ANY /admin/*path`), not the storefront theme's.
  - **`REMIX_ADMIN_PAGES` is deleted** (the React shell read it); its matcher moved into `#/ui/admin/remix-paths`. `adminLinkProps` now only marks links to admin URLs no page handles. With every page on Remix, the document-link helpers (`adminLinkProps`, the shell's `documentPaths`) could go in Phase 6.
  - **The import templates were broken on `master`:** React Router did not pass the loader's CSV `Response` through, so the page rendered without data and crashed (500). The Remix handler returns the CSV, as the loader meant to.
  - **A taken abandoned-cart step number crashed into the root error page** (`stepNumber` is unique; the React actions rethrew anything but their validation codes). A separate commit routes the three marketing create forms through `adminFormErrorMessage`: the duplicate message with the typed values kept, and the generic message for internal errors. Another routes import failures through it (React printed any error's message) and logs failed POS actions, which React swallowed.
  - **The marketing and POS pages show no result for their actions** (React showed none either): a refused action re-renders with `400`. Choosing no CSV file still sends an empty file part, so "Import" imports nothing and shows `created: 0` (as in React); the "CSV file is required" message only answers a request without the field.
  - **Gates:** lint, 180 test files / 1967 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 within 0.10 % (270 at 0 px; the logo's antialiasing at 5–7 px on the mobile POS page). The baseline reaches only the seeded pages, so after the browser checks the segment and step error states, an import result, an open POS session and the unknown-admin-URL 404 were captured on `master` and the branch (5 states × light/dark × desktop/mobile): 20/20 within 0.10 % (at most 7 px).
  - **Playwright, 25 checks** (on `master` 20/25: the two form errors answer `200`, the taken step number and the template download answer `500`, and their console errors):
    - The Remix shell's nav links open the three pages; the import page is titled "Import Data".
    - A segment without a name shows the error and keeps the typed rules; a segment is created and listed.
    - A campaign is created with "Send"; sending it marks it sent and drops the button.
    - The step form has its defaults; an invalid step number and a taken one show their errors and keep the name; a step is created and listed. "Run now" stays on the page. Cancel goes back.
    - A template downloads as CSV and the page stays. Importing without a file imports nothing; a customers CSV imports and shows the result.
    - A POS session opens at the picked location, a draft order is counted, and the session closes.
    - An unknown admin URL answers the 404 page. No console errors.

### Phase 6: Remove React Router, React, and Vite

**PR split (2026-12-08).** Five PRs, one at a time:

1. **6.1 React Router app:** the fallback, `react-router.config.js`, `app/entry.server.jsx`, `app/root.jsx`, the React Router dev and production wiring in `server.js` (the server serves `public/` itself), and the document-link helpers (`adminLinkProps`, `isRemixAdminPath`, the shell's `documentPaths`).
2. **6.2 Vite:** `vite.config.js` and the Vite-only extension workarounds and notes. `install-extension-deps.mjs` and `sync-extension-tw-sources.mjs` stay.
3. **6.3 Node-native modules:** imports with explicit extensions, `#/*` through `package.json` `"imports"`, no `scripts/node-loader`, one root `tsconfig.json` with `jsxImportSource: remix/component`.
4. **6.4 Dependencies:** the §6 removals, oxlint rules that block `react`/`react-router` imports, a dead-code sweep over `app/hooks` and `app/components`, and the UI kit fidelity check (`scripts/ui-kit-visual.mjs` renders React components).
5. **6.5 Docs:** CLAUDE.md, AGENTS.md and `.cursor/rules/ecommerce-architecture.mdc`.

Progress: 6.1 merged (#270). 6.2 merged (#271). 6.3 merged (#272). 6.4 merged (#273). 6.5 on branch `claude/sleepy-lovelace-02yq0h`.

- [x] Delete the fallback, `react-router.config.js`, `vite.config.js`, `app/entry.server.jsx`, `app/root.jsx`, and the Vite-only code (`import.meta.env.SSR` branches, the lazy theme globs). (6.1: everything but `vite.config.js`; 6.2: `vite.config.js`. No `import.meta.env` or `import.meta.glob` is left in `app/`; the Node loader's `import.meta.env` rewrite goes with the loader in 6.3.)
- [x] _(Phase 0)_ Codemod imports to explicit file extensions and map `#/*` through `package.json` `"imports"`, then delete the Node loader hooks. Update the CLAUDE.md "no file extensions" rule. Move the root `tsconfig`/`jsconfig` to `"jsxImportSource": "remix/component"` and drop the per-folder ones. (6.3: the codemod, `"imports"`, the CLAUDE.md rule and an `import/extensions` lint rule; the loader hooks shrink to extension code, see the 6.3 finding. 6.4: one root `tsconfig.json`; `jsconfig.json`, `app/ui/tsconfig.json` and `app/emails/tsconfig.json` are gone. The loader hooks stay for extension code.)
- [x] Remove dependencies (§6). Remove the oxlint React and React Router rules and add rules that block `react` and `react-router` imports in `app/**`, `app/themes/**`, and `app/plugins/**`. (6.4: all of §6 but the Phase 7 test packages; `no-restricted-imports` blocks them, `scripts/` included.)
- [x] Final CLAUDE.md, AGENTS.md, and `.cursor/rules/ecommerce-architecture.mdc` rewrite: the React Router sections become Remix v3 equivalents (route map, controllers, middleware, islands). (6.5: also the other Cursor rules (`general`, `routes`, `ui`, `utils`, `file-naming`, `jsdoc-types`, `email-providers`, `admin-design-language`; the React Router framework rule is deleted), the README stack and build output, and the admin design language references.)

Cleanup (§1.2):

- [x] Delete the Vite-only extension workarounds: `ssr.noExternal` for nested extension dependencies and the shared-graph build config. Keep `install-extension-deps.mjs` and `sync-extension-tw-sources.mjs`. (6.2: `vite.config.js` with `sharedServerGraphPlugin`; nothing listed `ssr.noExternal` anymore, only a comment in `#/core/extensions/deps.server`.)
- [x] Remove oxlint rules and `jsconfig` paths that only existed for React and Vite. Run a final dead-code sweep over `app/hooks/` and `app/components/` (React-only hooks such as `use-toaster` and `use-color-mode` are replaced by islands). (6.4: `app/components/` and `app/hooks/` are gone; the nav config moved to `app/ui/admin/`.)

Phase 6 findings:

- **6.1 (the React Router app).** `server.js` builds one router and serves it; nothing is forwarded. The router serves `public/` itself (`staticFiles`, one hour), which Vite did in development and `build/client` in production, so the Dockerfile now copies `public/`. `npm run build` only builds the stylesheet. `adminAuthMiddleware` looks the session up itself and answers with a plain redirect (React Router's `redirectDocument` added `X-Remix-Reload-Document`).
  - **The extension smoke check had nothing left to inspect** (`build/server`, `build/client`). It now loads the fixture theme from source with its own nested deps, as before, and checks that the asset server does not serve its code. It no longer probes `semver`: `allowPackages` also allows the dependencies of allowed packages, and `semver` is one, so `/_assets/npm/semver/index.js` is attempted and fails as CommonJS (`500`). No browser module imports it.
  - **`/__manifest` is now a storefront page URL** (`/:slug`), so it answers the theme's 404 like any unknown page.
  - **Gates need the installed default theme to load.** `@bermooda/theme-default` on `master` declares `engine: ">=0.14.0"`, and the platform is still `0.13.0` until the release PR (#249) merges, so a production server skips the theme (`GET /api/admin/v1/themes` then has no `activeTheme`). The gate runs patched the installed copy's `engine` (it is not in the repository). `contract:verify` also needs `.env` (`HEALTH_TOKEN`); run it with `npm run contract:verify`, not `node scripts/http-contract.mjs`.
  - **The default channel is created at startup**, so a `master` and a branch server started on copies of one database give it different ids, and `visual:admin` reports its detail page as missing. Compared by hand: identical.
  - **Gates:** lint, 179 test files / 1963 tests, build, extension smoke build, `contract:verify` 124/124 on a fresh database, `visual:admin` 272/272 at 0 px (production servers of `master` and the branch, one after the other, on copies of one seeded database). `npm run dev:server` starts, serves `public/` and restarts on a server module edit.
  - **Playwright, 17 checks:** the storefront home, favicon, stylesheet and entry script; a product link (client navigation); add to cart; search; the theme 404; the account sign-in page; admin sign-in to the dashboard; the logos; a sidebar link and the command palette navigate; a product editor opens; a settings save shows "Saved"; the admin 404; the mobile drawer opens and closes on Escape; no console errors or failed requests.
- **6.2 (Vite).** Only `vite.config.js`, the two Vite packages and comments were left. Gates: lint, 179 test files / 1963 tests, build, extension smoke build, `contract:verify` 124/124, `visual:admin` 272/272 within 0.10 %, Playwright 17/17.
- **6.3 (Node-native modules).** A codemod named the file in 675 files' relative and `#/` imports (it probes `.js`, `.jsx`, `.mjs`, `.ts`, `.tsx`, `.json`, then `index.*`), `package.json` `"imports"` maps `#/*` and `#bermooda.config`, Vitest resolves them without aliases, and oxlint's `import/extensions` (`always`, packages ignored) keeps it that way outside themes and plugins. The loader hooks shrink to extension code (below): `resolve` only acts for importers under `app/themes/<slug>/` or `app/plugins/<slug>/`, and the `import.meta.env` rewrite is gone. The browser side needed nothing: the asset server resolves explicit extensions like extensionless ones.
  - **Gates:** lint, 179 test files / 1960 tests (the loader's tests shrank with it), build, extension smoke build, `contract:verify` 124/124, `visual:admin` 272/272 within 0.10 %, Playwright 17/17. `npm run dev:server` starts, serves `/_assets/app/ui/public/entry.js` and restarts on a server module edit.
- **6.4 (dependencies).** 16 packages removed (`react`, `react-dom`, `react-router`, `@react-router/dev`, `@react-router/node`, `@headlessui/react`, `@heroicons/react`, `@dnd-kit/react`, `@dnd-kit/helpers`, `clsx`, `sonner`, `@types/react`, `@types/react-dom`, `@testing-library/{dom,react,jest-dom}`), `heroicons` (SVGs, dev) added. `react` stays in `node_modules` as a peer of better-auth and Prisma Studio; nothing of ours imports it.
  - **`handleError` returned React Router's `data()`.** It now returns `dataWithStatus(data, status)` from `#/libs/error`, the same `{ data, init }` shape, and the storefront page checks `isDataWithStatus` instead of `type === 'DataWithResponseInit'`.
  - **The icon generator rendered `@heroicons/react`.** It reads the `heroicons` SVG files now and reproduces the committed modules byte for byte (`--check`). It also collects names from kit imports and keeps existing exports, which fixes the Phase 5 finding that a run would drop the default theme's icons. `npm run icons:generate` itself was not run.
  - **The UI kit fidelity check** (`visual:ui -- fidelity`) compared the editor form with the React admin components; it is removed with them.
  - **Prisma's client generator reads `tsconfig.json`.** With `moduleResolution: "bundler"` it emits extensionless imports (`./internal/class`), which Node cannot load; with no tsconfig (before) or with `allowImportingTsExtensions`, it keeps `.ts`. The root tsconfig sets `allowImportingTsExtensions`; the regenerated client is identical to the old one.
  - **Dropping the `plugins` key of `.oxlintrc.json` enables oxlint's default plugins** (unicorn warnings appeared); it is `[]` now, the old set without `react`.
  - **Gates:** lint, 177 test files / 1952 tests (the React-only tests went with their code), build, extension smoke build, `contract:verify` 124/124, `visual:admin` 272/272 within 0.10 %, Playwright 17/17, `visual:ui -- check` 10/10.
- **6.5 (docs).** CLAUDE.md's migration section becomes "Remix v3" (no React, React Router or Vite), and its component, hook and React Router route sections become "UI" and "Routes" (route map, controllers, layout modules, middleware, `fetchApp`, `dataWithStatus`). The rules now name the real auth wiring: the signed-in admin group applies `adminAuthMiddleware`, the admin API uses API keys, and the account group has its own middleware (`customerAuthMiddleware` is for other customer-only handlers). AGENTS.md drops the Vite dev server and the shared server graph. The Cursor rules follow CLAUDE.md: `react-router/routes.mdc`, `components.mdc` and `utils-hooks.mdc` are renamed to `routes.mdc`, `ui.mdc` and `utils.mdc` (a move commit) and rewritten.
  - **Phase 6 is done.** What is left of the pre-Remix stack is Vitest with happy-dom (Phase 7, optional) and the extension part of the Node loader (the 6.3 finding).
- **The Node loader cannot go entirely (for 6.3).** Themes and plugins import core modules as `#/core/…`, without extensions (theme-default, plugin-resend). Node resolves `#` imports against the importing file's nearest `package.json`, which is the extension's own, so the shop's `"imports"` field does not apply to them, and an extension's `"imports"` cannot point outside its folder. The shop's own code can move to explicit extensions and `package.json` `"imports"`; a small resolve hook stays for extension code.
- **The CLI's update list is out of date (for the CLI).** `bermooda update` copies `UPDATE_CORE_PATHS` into a shop that is not a git checkout. The list still names the React Router files and lacks `app/ui` (Phase 3) and `app/assets.server.js`, and an update never deletes files a release dropped.

### Phase 7 (optional): Tests on `remix/test`

- [ ] Move the `server` Vitest project to `remix/test` + `node:test` and the `unit` (happy-dom) project to `remix/component/test`. Then remove `vitest`, `@vitest/coverage-v8` (use `node --experimental-test-coverage` and keep the 80 % `app/core` threshold), and `happy-dom`. This phase is separate on purpose: it touches about 300 test files and is not required by the framework switch. Until it is done, Vitest keeps `vite` as a dev-only transitive dependency. _(7.1: the tests run on `node --test` with `node:test` and `remix/assert`, not on the `remix test` runner; see the spike.)_

**Spike (7.1, 2026-12-09, `remix` 3.3.0).** Four tests were ported: a server test with a module mock (`app/core/inventory/tracking/index.test.server.js`), a route test through `fetchApp` with a module mock (`app/routes/robots.test.js`), a component test (`app/ui/admin/alert.test.server.jsx`, `renderToString`) and a `unit` test (`app/ui/public/cx.test.js`). The suite has 177 files and 1952 tests, not about 300 files.

- **Runner: `node --test`, not `remix test`.** Both run the ported files. `remix test` (forked worker per file, `remix.json`) cannot keep the coverage gate: its coverage maps only `.ts`/`.tsx` files (`collectServerCoverageMap` in `@remix-run/test`) and reports 0 % for our `.js` code. Node's runner has `--experimental-test-coverage` with `--test-coverage-include`, `--test-coverage-exclude` and line, branch and function thresholds (no statement threshold), and fails the run below them. So test files import `describe`, `it`, hooks and `mock` from `node:test`, and assertions from `remix/assert`. `remix/test` mirrors the `node:test` API, so moving to its runner later, once it covers JavaScript, is an import change.
- **`remix/component/test` has nothing to move.** None of the 20 `unit` (happy-dom) files touches the DOM: they test pure functions and run on `node --test` like the rest, so happy-dom goes with the `unit` project. `render()` from `remix/component/test` runs only in the browser runner (`remix test --type browser`, Playwright), whose test server compiles only `.ts`/`.tsx`: a `.jsx` browser test fails to load (es-module-lexer parses raw JSX). Islands stay covered by the Playwright gates; component tests that render to HTML (`*.test.server.jsx`) stay server tests.
- **Command:** `node --import remix/node-tsx --import ./scripts/node-loader/register.mjs --experimental-test-module-mocks --disable-warning=ExperimentalWarning --test --test-force-exit --test-global-setup=app/test/global-setup.js <files>`. `remix/node-tsx` compiles `.jsx` with the root `tsconfig.json` (`jsxImportSource: remix/component`). `--test-force-exit` ends a file's process when its tests are done: a router test starts queue polling and keeps the event loop alive (Vitest tears its workers down). The default isolation runs each file in its own process, as Vitest's forks did. The Node loader hook (the 6.3 finding) is registered as for `npm start`, for tests that load the installed theme.
- **Module mocks (`vi.mock`, 431 calls).** `mockModule(specifier, exports)` in `#/test/helpers/mock.js` wraps Node's `mock.module()` (`--experimental-test-module-mocks`; it must be on the command line, `NODE_OPTIONS` refuses it). Two differences from Vitest: nothing is hoisted, so a file registers its mocks first and imports what they affect with `await import(…)` (top-level await); and ESM checks imported names when it links, so a mock with only some exports breaks every importer of another name (`does not provide an export named …`). `mockModule` therefore imports the real module and overrides the given exports; `{ actual: false }` skips the real module. All mocked specifiers are `#/…` or package names, which resolve the same from the helper. `vi.hoisted` becomes plain top-level code before the mocks.
- **Mock functions (`vi.fn`, 1242 calls).** `fn()` in the same helper is a `node:test` `mock.fn` (`mock.calls[i].arguments`, which the `toHaveBeenCalled*` matchers of `remix/assert` read) with `mockReturnValue`, `mockResolvedValue`, `mockRejectedValue`, their `*Once` forms and `mockImplementation(Once)`. The shortcuts matter: `mockResolvedValue` alone has 1202 calls, and `mock.mockImplementationOnce()` of `node:test` targets the next call index and replaces an override already set there, where Vitest queues: `fn()` keeps the queue. `makePrismaMock` and `makeLoggerMock` move to the helper. Call history is read as `mock.calls[i].arguments` (Vitest: `mock.calls[i]`, about 60 places).
- **Per-file setup (`app/test-setup.js`).** `node:test` has no setup files. `QUEUE_DATABASE_PATH=:memory:` moves to `globalSetup` in `app/test/global-setup.js` (`--test-global-setup`); it runs once in the runner process, and the per-file processes inherit the variable, so each file still gets its own in-memory queue database. `vi.clearAllMocks()` after every test becomes a root `afterEach` that the helper registers when a file imports it: it clears the call history of every `fn()` mock, implementations stay.
- **Prisma test databases (`getTestDatabaseUrl`, `#/test/helpers/db.js`).** No test uses it; it is a pure function and carries over unchanged. There is no Vitest worker id under `node --test`: a file that needs its own SQLite file passes one (`process.pid` is unique per file process).
- **Assertions.** `expect` from `remix/assert` covers most matchers. It has no `toHaveBeenCalledOnce` (`toHaveBeenCalledTimes(1)`), `toHaveBeenLastCalledWith`, `toStrictEqual` (its `toEqual` is already strict), `toThrowError` (`toThrow`), `toBeTypeOf` or `toMatchFileSnapshot`, and of the asymmetric matchers only a top-level `expect.objectContaining`: `expect.any`, `arrayContaining`, `stringMatching`, `anything`, and an `objectContaining` nested in `toEqual` or `toHaveBeenCalledWith` arguments become explicit checks on `mock.calls[i].arguments` (`toMatchObject` is recursive). Its deep equality is strict where Vitest's `toEqual` is lenient: `undefined` properties, prototypes (class instances, null-prototype objects) count. Ports make such expectations exact.

**Transition.** `scripts/test-node.mjs` (temporary) runs the test files that import `node:test`, and `vitest.config.js` excludes them, so each file runs once and `npm run test` runs both (`vitest run && npm run test:node`). Coverage: `npm run test:coverage` reports both, without a threshold on the `node:test` part until the last PR. The 80 % `app/core` threshold already fails on `master` with Vitest (lines 73.6 %, branches 63.3 %, functions 76.5 %, statements 72.3 %); CI runs `npm run test`, not coverage, so nothing gates it.

**PR split.** One area per PR, one at a time; each PR converts whole directories and drops nothing (file and test counts stay 177 / 1952 until a PR says otherwise):

1. **7.1 Spike:** the helpers (`#/test/helpers/mock.js`, `app/test/global-setup.js`), `scripts/test-node.mjs`, the four files above, this record.
2. **7.2 `unit` project:** the other 19 `unit` files; the `unit` Vitest project and `happy-dom` go. `#/test/helpers/html-tree.js` parsed HTML with happy-dom, so the email snapshot test (`app/emails/render.test.server.js`) moves here too.
3. **7.3 Small areas:** `scripts/` (8), `app/ui` (6 more), `app/emails` (3 more), `app/utils` (10), `app/assets.test.server.js`, `app/router.test.server.js`.
4. **7.4 `app/libs`** (21 files).
5. **7.5 `app/routes`** (29 files, about 7,000 lines; split in two if the diff is too large).
6. **7.6–7.8 `app/core`** in three alphabetical parts (about 95 files, 23,500 lines).
7. **7.9 Vitest:** remove `vitest`, `@vitest/coverage-v8`, `vitest.config.js`, `app/test-setup.js`, `#/test/helpers/mocks.js` and `scripts/test-node.mjs`; `npm run test` calls `node --test` with globs, `npm run test:coverage` adds `--experimental-test-coverage` with the 80 % `app/core` thresholds; `docs/testing.md`, AGENTS.md and CLAUDE.md.

**Other repositories.** `theme-default` and `plugin-resend` have no tests (plugin-resend's compatibility test is `app/core/plugins/plugin-resend.test.server.js` here). `bermooda/cli` (Vitest, 23 files in `test/`) and `bermooda/mcp` (Vitest, 2 files) test Node CLIs, not Remix code, so this phase does not move them.

Progress: 7.1 merged (#275). 7.2 merged (#276). 7.3 on branch `claude/hopeful-galileo-btsgs1`.

- **7.1 (spike).** Gates: lint, 177 files / 1952 tests (Vitest 173 / 1944, `node:test` 4 / 8), build; CI ran both parts.
- **7.2 (`unit` project, happy-dom).** A codemod (not committed) does the mechanical part: the `vitest` import, `vi.mock` to `mockModule` with the imports after it made dynamic, `vi.fn`, `vi.hoisted`, the renamed matchers, `mock.calls[i][j]`. Hand work is what it flags.
  - **`it.each` does not exist in `node:test`** (18 calls). It becomes a `for…of` over the same rows with a template-literal name (`%s` → `${x}`, `%j` → `${JSON.stringify(x)}`), one `it` per row, so the test count stays.
  - **`expect.arrayContaining`, `expect.any(Function)`, `toBeTypeOf`** became a `toContain` loop, the expected function itself and `typeof`.
  - **`htmlTree` without happy-dom.** A small tokenizer (void and raw-text elements, comments, doctype, character references) builds the tree. The 20 email snapshot files are byte-identical; happy-dom decoded character references inside comments, so the tokenizer does too. Only our renderers' well-formed markup is parsed; a browser's error recovery is not.
  - **File snapshots:** `toMatchFileSnapshot` becomes `t.assert.fileSnapshot(value, path, { serializers: [identity] })` (Node 24), which writes raw text and fails on a missing or different file; `--test-update-snapshots` updates. **Fake `Date`:** `vi.useFakeTimers({ toFake: ['Date'] })` + `setSystemTime` becomes `mock.timers.enable({ apis: ['Date'], now })` of `node:test`.
  - **Gates:** lint, 177 files / 1952 tests (Vitest 153 / 1766, `node:test` 24 / 186), build.
- **7.3 (scripts, `app/ui`, `app/emails`, `app/utils`, `app/assets`, `app/router`).** 25 files.
  - **Asymmetric matchers get a helper after all.** `expect.objectContaining`, `expect.any` and the like sit inside `toHaveBeenCalledWith` arguments and `toEqual` values all over the suite (about 300 places). Rewriting each into explicit checks would change what many tests check ("some call matched" becomes "the first call matched"). `#/test/helpers/expect.js` provides `match.any/anything/objectContaining/arrayContaining/stringMatching/stringContaining`, usable at any depth, with `expectCalledWith`, `expectNotCalledWith`, `expectNthCalledWith`, `expectLastCalledWith`, `expectEqual` and `expectMatchObject`. These compare like Vitest's `toEqual` (`undefined` properties ignored, no prototype check), and `matching(…)` is a predicate for `toThrow()`. Plain assertions stay on `remix/assert`; a codemod pass rewrites only the assertions with such matchers.
  - **`vi.resetModules()` has no ESM equivalent.** `importFresh(specifier)` imports the module again with a query (`?fresh=n`): the module is evaluated again, its imports are not. That is enough where the module itself reads `process.env` at its top level (`#/utils/cookies`) or registers jobs on import (`#/emails/job.server.js`).
  - **ESM exports cannot be spied on** (`vi.spyOn(namespace, 'export')`): the namespace is frozen. The router test mocks `#/ui/page.server.jsx` with a `fn()` that calls the real `renderErrorPage` until a test overrides it.
  - **`stubEnv`/`unstubAllEnvs` and `stubGlobal`/`unstubAllGlobals`** in `#/test/helpers/mock.js` replace Vitest's. `expect(value, message)` (Vitest's message argument) stays: `remix/assert` ignores the second argument.
  - **Gates:** lint, 177 files / 1952 tests (Vitest 128 / 1612, `node:test` 49 / 340), build.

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

| Risk                                                                                      | Mitigation                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI rewrite size (~180 page routes, 59 admin components, 32 theme components, 25 emails)   | Strangler phases. Mechanical JSX carries over. Shared islands for the recurring `useFetcher`/`useNavigation` patterns.                                                                               |
| Admin visual drift (focus rings, transitions, portal stacking, `data-*` state variants)   | Spike C showed 0 px for the shell. Pixel-diff gate on every admin PR. Class-variant codemod onto `@remix-run/ui` attributes                                                                          |
| An accidental 1.0.0 (or CLI 2.0.0) release from a breaking-change commit                  | §1.1: no `!`/`BREAKING CHANGE:` markers; `bump-minor-pre-major: true` in every 0.x repo; CLI changes stay backward compatible                                                                        |
| Remix 3 API churn (young major; `remix/ui` → `@remix-run/ui` already moved)               | Exact version pins. Upgrade deliberately. Thin wrappers (`render()`, UI kit, theme SDK) so churn hits one place.                                                                                     |
| Third-party React themes and plugins break                                                | `bermooda.contract` soft-skip (reuses the engine skip path), admin notice, porting guide, unchanged descriptor and props contracts. The ecosystem is first-party today, so breaking now is cheapest. |
| Lost client interactivity (command palette, POS, product editor, checkout)                | Port these last within their phase, with Playwright flows per island                                                                                                                                 |
| Tailwind outside the asset pipeline                                                       | Tailwind CLI watch plus the existing extension-sources sync. Spike B confirms it.                                                                                                                    |
| Two pipelines during transition (Vite for the fallback, `remix/assets` for native routes) | Accepted temporarily. Removed in Phase 6.                                                                                                                                                            |

## 8. Repositories touched

| Repo                     | Change                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `bermooda/bermooda`      | Everything above                                                                                    |
| `bermooda/theme-default` | Full component port in Phase 4, peer dependencies, `engine` bump                                    |
| `bermooda/cli`           | Phase 1 (dev command, managed-file list, download ignore list), Phase 6 (remove React Router files) |
| `bermooda/plugin-resend` | None. Server-only. Add it to the Phase 4 compatibility test.                                        |
| `bermooda/mcp`           | None. No framework coupling (talks to the REST API, which keeps its contract).                      |
