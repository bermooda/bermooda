# bermooda — Claude Code rules

Project-wide conventions. Operational/setup notes live in [AGENTS.md](AGENTS.md).

bermooda is an open-source ecommerce platform: one app with a themed storefront, merchant admin, and REST API. Ecommerce domain logic lives in `app/core/*`; do not add new shop workflows under `app/services`.

This ruleset intentionally keeps only non-obvious, repository-specific requirements. Favor existing patterns in nearby files over introducing new abstractions.

## Remix v3 migration (in progress)

bermooda is moving fully to Remix v3 and dropping React and React Router. See the [migration plan](docs/superpowers/plans/2026-12-03-remix-v3-migration.md). Remix v3 is not React: it has its own component model, `remix/component`.

- `server.js` runs the Remix v3 server. Its router (`app/router.js`, `remix/router`) answers what it can and forwards every other request to the React Router app.
- **React and React Router code is legacy:** `app/root.jsx`, `app/entry.server.jsx`, the React Router route modules in `app/routes/**` and the config (default export) in `app/routes.js`, React components and hooks. Fix bugs in it and keep it working, but do not extend it. Do not add React Router route modules, React components, or React-only dependencies. If a task needs a new page before its surface has moved to Remix (plan Phases 3–5), ask the user first.
- New server code (routes, handlers, middleware) uses Remix v3 APIs and goes in the Remix router. New UI uses `remix/component`.
- **Remix UI lives in `app/ui/`** ([README](app/ui/README.md)): `renderPage` (`#/ui/page.server`), `Document`, the per-request `AppContext` (`getT(handle)`, `getFormatPrice(handle)`, …), and in `app/ui/public/` the browser entry, islands and UI kit. A folder with Remix JSX needs a `tsconfig.json` with `"jsxImportSource": "remix/component"` and `"allowJs": true` (like `app/ui/`, `app/emails/`); never put one where React files live. Browser code goes in `public/` folders: the asset server (`#/assets.server`, mounted at `/_assets`) serves nothing else, never `*.server.*` or tests.
- **Native Remix handlers** live in `app/routes/**` next to the legacy modules. The named export `routes` of `app/routes.js` is the Remix route map; it mirrors the file tree, and a node's leaves are its methods (`index`/`show` GET, `create`/`action` POST, `update` PATCH, `replace` PUT, `destroy` DELETE). Each handler module (`.js`) default-exports `createController(routes.<node>, { middleware?, actions })`; a group's `_layout.js` exports its `middleware` and `controllers`; `app/router.js` maps them (`mapController` answers missing methods with `405` + `Allow`). Return error responses, never throw them. Route tests use `fetchApp` from `#/test/helpers/router`. A URL that moves leaves the React Router config in the same change.
- For Remix v3 APIs, read the docs of the installed version: `node_modules/remix/INDEX.md` and `node_modules/remix/guides/`. Do not rely on memory or web results: Remix v3 differs from Remix 1/2 and from React Router.
- A change that affects shops, themes or plugins adds a note to [docs/upgrading/remix-v3.md](docs/upgrading/remix-v3.md).
- Node ≥ 24.3. `npm start` and `npm run dev:server` run `server.js` from source with `remix/node-tsx` and the hooks in `scripts/node-loader/` (which resolve the `#/…` and extensionless imports of installed themes and plugins; the shop's own code resolves natively). Server code finds themes, plugins and catalogs at runtime with `#/core/extensions/discovery.server`; do not add `import.meta.glob` on the server.

## Core

- Make the smallest change that fully solves the task.
- In `app/`, write JavaScript/JSX (not TypeScript) unless explicitly requested.
- Add new persistent rules only when they fix repeated agent mistakes.

## Imports and logging

- For imports inside `app/`, use the `#/*` alias instead of deep relative paths (`#/*` maps to `./app/*` through the `imports` field of [package.json](package.json)).
- **Exception — themes and plugins:** inside `app/themes/<slug>/` and `app/plugins/<slug>/`, import sibling files in the same theme/plugin with **relative** paths. Keep `#/…` only for core app modules (`#/core`, `#/components`, `#/libs`, `#/utils`, etc.). Outside themes/plugins, continue to load them via `#/themes/…` and `#/plugins/…`.
- Name the file in every relative and `#/` import, extension included (`#/core/cart/index.server.js`, `./page.jsx`, `./folder/index.js`); Node resolves them natively. `oxlint` enforces it outside themes and plugins. Import JSON with `with { type: 'json' }`.
- On the server, use `#/utils/logger.server` for logging; avoid `console.log`.

## Validation

- Before finishing, run at least one relevant validation step for touched code (targeted test, lint, or build command).

## File naming (`app/**/*.{js,jsx}`)

- Use lowercase, hyphenated file and directory names.
- Use `PascalCase` for exported React component function names.
- Use `.jsx` for files containing JSX; `.js` for non-JSX modules.
- Add `.server` before the extension for server-only modules (`*.server.js`, `*.server.jsx`).
- Custom hooks in `app/hooks` use `use-*.jsx` naming.
- Layout route modules use `_layout.jsx` (`_layout.js` for a Remix handler group).
- Use `index.jsx` / `index.js` only for directory entry modules.

## Components (`app/components/**`, `app/themes/**`)

Keep component rules short and practical. Favor existing patterns in nearby files.

**Placement**

- Reusable primitives in `app/components/ui/` (React, legacy) and `app/ui/public/` (Remix).
- Admin back-office UI in `app/components/admin/`.
- Shared auth chrome in `app/components/auth/`.
- Marketing/landing pages in `app/components/landing/`.
- **Storefront page UI** in `app/themes/<name>/components/` (not `app/components/`).
- Keep route-level data loading/mutations in routes and `app/core`, not in shared UI primitives.

**Boundaries**

- `ui` components are presentation-focused and reusable.
- Feature components can compose UI components and local hooks.
- Move business workflows to `app/core` when logic grows beyond view orchestration.
- Theme components receive data via props/loaders; do not import `app/core/*.server` from theme code.

**Naming**

- Component file names are lowercase and hyphenated.
- Component function names are PascalCase.

## Libs vs core (`app/libs/**`, `app/core/**`)

**`app/libs`** — infrastructure and integrations (auth setup, db clients, queue, third-party SDK wrappers, alerting). Keep modules reusable and low-level. Do not put domain workflows here.

**Alerting** — production errors and ops notifications use the provider registry in `#/libs/alerting/index.server` (`sendErrorAlert`, `sendAlertMessage`). Default provider is Telegram. Route handlers use `handleError` from `#/libs/error/index.server`. See [.cursor/rules/alerting.mdc](.cursor/rules/alerting.mdc).

**`app/core`** — domain/business workflows that orchestrate libs and persistence (catalog, cart, orders, payments, shipping, customers, etc.). Core modules may depend on libs and other core modules. **Do not add new ecommerce code under `app/services`.**

**Dependency boundary**

- `core -> libs` is allowed.
- `libs -> core` is not allowed.

**File pattern**

- Prefer `*.server.js` for server-only modules in both directories.

See also [.cursor/rules/ecommerce-architecture.mdc](.cursor/rules/ecommerce-architecture.mdc) for themes, plugins, auth, and route surfaces.

## Utils and hooks (`app/utils/**`, `app/hooks/**`)

**`app/utils`**

- Reusable helper functions.
- Keep utilities small and mostly side-effect free.
- Use `*.server.js` for server-only utilities.
- Do not place business workflows here (use `app/core`).

**`app/hooks`**

- Reusable React state/effect logic.
- Hook files named `use-*.jsx`; hook functions start with `use`.
- If logic does not need React, move it to `app/utils`.

**Shared boundaries**

- Keep data-layer workflows in routes and `app/core`, not in generic hooks/utils.

## React Router (legacy)

The React Router app serves every request the Remix router does not answer. Maintain it; do not extend it (see [Remix v3 migration](#remix-v3-migration-in-progress)). When you change existing React Router code:

- Do not import `remix/*` in React Router modules. Remix code lives in `server.js`, `app/router.js` and the modules they load.
- Define URL mappings in [app/routes.js](app/routes.js), not via route-file naming conventions.
- When removing a route module (or moving it to Remix), update `app/routes.js` in the same change.
- Use React Router loaders/actions for server data work in existing route modules.

Reference: https://reactrouter.com/home

## Routes (`app/routes/**`, legacy)

**Surfaces** — `storefront/` (shop), `admin/` (back office), `api/v1/` (public API), `api/admin/v1/` (admin API), `webhooks/`, `auth/`. Plugin dispatchers: `admin/plugins/$pluginId`, `storefront/apps/$pluginId`.

**File layout** — do **not** use React Router filename dot routing (avoid `account.orders.jsx`). Prefer nested directories.

| Rule                                    | Example                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Nested paths are directories            | `storefront/account/orders.jsx`, not `storefront/account.orders.jsx`                                                                           |
| Only layout files use a leading `_`     | `storefront/_layout.jsx`, `storefront/account/_layout.jsx`                                                                                     |
| Index routes are plain `index.jsx`      | `storefront/account/index.jsx` (never `_index.jsx`)                                                                                            |
| Dynamic segments stay in the filename   | `webhooks/$provider.jsx`                                                                                                                       |
| No `.server` in route or test filenames | `webhooks/$provider.jsx` and `webhooks/$provider.test.jsx` — not `$provider.server.jsx`. Put server-only helpers in `#/libs/*.server` instead. |

Configure explicit URLs in [app/routes.js](app/routes.js) to match this tree.

**Conventions**

- Configure route paths in [app/routes.js](app/routes.js).
- Route modules default-export a route component function (typically `PascalCaseRoute` naming).
- Export `meta` when the page should set title/metadata.

**Data and mutations**

- Read data in `loader`.
- Handle mutations in `action`, typically from `<Form>` or `fetcher` submissions.
- Call `app/core/*` for domain logic; keep routes thin.

**Auth and errors**

Dual auth — admin/staff and customers are separate better-auth instances ([docs/auth.md](docs/auth.md)).

- **Admin routes** — `authenticate(request)` in layout loaders; Remix controllers use `adminAuthMiddleware` from `#/libs/auth/admin/index.server`.
- **Customer account routes** — `getCustomerSession(request)` in layout loaders; Remix controllers use `customerAuthMiddleware` from `#/libs/auth/customer/index.server`.
- In loader/action `catch` blocks, return `handleError` from `#/libs/error/index.server` (logs + production alert via `#/libs/alerting/index.server`).
- For background jobs or direct alerts, use `sendErrorAlert` / `sendAlertMessage` from `#/libs/alerting/index.server`.

**Boundaries**

- Keep route orchestration in route modules.
- Move reusable UI to `app/components` (admin) or `app/themes/<name>/components/` (storefront).
- Move domain workflows to `app/core`.

## Themes and plugins

- **Themes** — `app/themes/<name>/` (manifest, components, i18n). See [docs/themes.md](docs/themes.md).
- **Plugins** — `app/plugins/<id>/` (manifest, hooks, blocks, admin routes). See [docs/plugins.md](docs/plugins.md).
- Inside themes/plugins, use relative imports for sibling modules; keep `#/…` for core app modules.
- Every theme and plugin `package.json` sets `"type": "module"`: Node runs extensions from source.
- Storefront locale is cookie-driven, not in URL paths (`app/core/i18n/`).

## Emails

- Shop transactional: `app/emails/shop/`.
- Auth: `app/emails/templates/`.
- Queue: `#/emails/job.server`.

## Prisma schema changes (`prisma/schema.prisma`)

When `prisma/schema.prisma` changes, complete these steps before finishing:

1. Create a migration: `npm run prisma:migrate -- --name <descriptive_snake_case_name>`. Confirm generated SQL in `prisma/migrations/` matches the intent.
2. Always regenerate with: `DATABASE_URL="file:./prisma/dev.db" npm run prisma:generate`.
3. Always use `npm run prisma:generate` — do not call `npx prisma generate` or `prisma generate` directly. The generated client under `app/generated/prisma/` is gitignored; do not commit it.

Do not ship schema changes without a migration.
