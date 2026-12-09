# bermooda — Claude Code rules

Project-wide conventions. Operational/setup notes live in [AGENTS.md](AGENTS.md).

bermooda is an open-source ecommerce platform: one app with a themed storefront, merchant admin, and REST API. Ecommerce domain logic lives in `app/core/*`; do not add new shop workflows under `app/services`.

This ruleset intentionally keeps only non-obvious, repository-specific requirements. Favor existing patterns in nearby files over introducing new abstractions.

## Remix v3

bermooda runs on Remix v3: `remix/router` on the server, `remix/component` for UI. Remix v3 is not React and not Remix 1/2: it has its own component model and router. There is no React, React Router or Vite; do not add them or React-only dependencies (`npm run lint` blocks `react`, `react-dom`, `react-router` and their UI libraries).

- For Remix v3 APIs, read the docs of the installed version: `node_modules/remix/INDEX.md` and `node_modules/remix/guides/`. Do not rely on memory or web results.
- `server.js` serves the router of `app/router.js`, which answers every request: the route map, `public/` (static files) and the asset server at `/_assets` (`#/assets.server.js`).
- **Remix UI lives in `app/ui/`** ([README](app/ui/README.md)): `renderPage` (`#/ui/page.server.jsx`), `Document`, the per-request `AppContext` (`getT(handle)`, `getLocale(handle)`, `getFormatPrice(handle)`, …), the admin pages (`app/ui/admin/`), and in `app/ui/public/` the browser entry, islands (`clientEntry`) and UI kit. The root `tsconfig.json` sets `"jsxImportSource": "remix/component"` for all of `app/`; themes and plugins ship their own.
- Browser code goes in `public/` folders: the asset server serves nothing else, never `*.server.*` or tests.
- A change that affects shops, themes or plugins adds a note to [docs/upgrading/remix-v3.md](docs/upgrading/remix-v3.md).
- Node ≥ 24.3. `npm start` and `npm run dev:server` run `server.js` from source with `remix/node-tsx` and the hooks in `scripts/node-loader/` (which resolve the `#/…` and extensionless imports of installed themes and plugins; the shop's own code resolves natively). Server code finds themes, plugins and catalogs at runtime with `#/core/extensions/discovery.server.js`; do not use `import.meta.glob`.

## Core

- Make the smallest change that fully solves the task.
- In `app/`, write JavaScript/JSX (not TypeScript) unless explicitly requested.
- Add new persistent rules only when they fix repeated agent mistakes.

## Imports and logging

- For imports inside `app/`, use the `#/*` alias instead of deep relative paths (`#/*` maps to `./app/*` through the `imports` field of [package.json](package.json)).
- **Exception — themes and plugins:** inside `app/themes/<slug>/` and `app/plugins/<slug>/`, import sibling files in the same theme/plugin with **relative** paths. Keep `#/…` only for core app modules (`#/core`, `#/libs`, `#/ui`, `#/utils`, etc.). Outside themes/plugins, continue to load them via `#/themes/…` and `#/plugins/…`.
- Name the file in every relative and `#/` import, extension included (`#/core/cart/index.server.js`, `./page.jsx`, `./folder/index.js`); Node resolves them natively. `oxlint` enforces it outside themes and plugins. Import JSON with `with { type: 'json' }`.
- On the server, use `#/utils/logger.server.js` for logging; avoid `console.log`.

## Validation

- Before finishing, run at least one relevant validation step for touched code (targeted test, lint, or build command).

## File naming (`app/**/*.{js,jsx}`)

- Use lowercase, hyphenated file and directory names.
- Use `PascalCase` for exported component function names.
- Use `.jsx` for files containing JSX; `.js` for non-JSX modules.
- Add `.server` before the extension for server-only modules (`*.server.js`, `*.server.jsx`).
- Use `index.jsx` / `index.js` only for directory entry modules.

## UI (`app/ui/**`, `app/themes/**`, `app/emails/**`)

Favor existing patterns in nearby files.

**Placement**

- UI kit primitives and islands in `app/ui/public/` (see the [README](app/ui/README.md) before adding one).
- Admin back-office pages in `app/ui/admin/` (`renderAdminPage`), their islands in `app/ui/admin/public/`.
- Shared page chrome (document, error and 404 pages) in `app/ui/`; storefront page plumbing in `app/ui/storefront/`.
- **Storefront page UI** in `app/themes/<name>/components/`, not in `app/ui/`.
- Keep data loading and mutations in route handlers and `app/core`, not in UI components.

**Boundaries**

- UI kit components are presentation-focused and reusable.
- An island is the only code that runs in the browser: keep it small, pass it serializable props, and render the rest on the server.
- Move business workflows to `app/core` when logic grows beyond view orchestration.
- Theme components receive data via props; do not import `app/core/*.server` from theme code.

## Libs vs core (`app/libs/**`, `app/core/**`)

**`app/libs`** — infrastructure and integrations (auth setup, db clients, queue, third-party SDK wrappers, alerting). Keep modules reusable and low-level. Do not put domain workflows here.

**Alerting** — production errors and ops notifications use the provider registry in `#/libs/alerting/index.server.js` (`sendErrorAlert`, `sendAlertMessage`). Default provider is Telegram. Route handlers use `handleError` from `#/libs/error/index.server.js`. See [.cursor/rules/alerting.mdc](.cursor/rules/alerting.mdc).

**`app/core`** — domain/business workflows that orchestrate libs and persistence (catalog, cart, orders, payments, shipping, customers, etc.). Core modules may depend on libs and other core modules. **Do not add new ecommerce code under `app/services`.**

**Dependency boundary**

- `core -> libs` is allowed.
- `libs -> core` is not allowed.

**File pattern**

- Prefer `*.server.js` for server-only modules in both directories.

See also [.cursor/rules/ecommerce-architecture.mdc](.cursor/rules/ecommerce-architecture.mdc) for themes, plugins, auth, and route surfaces.

## Utils (`app/utils/**`)

- Reusable helper functions. Keep them small and mostly side-effect free.
- Use `*.server.js` for server-only utilities.
- Do not place business workflows here (use `app/core`).

## Routes (`app/routes/**`, `app/routes.js`, `app/router.js`)

**Surfaces** — `storefront/` (shop), `admin/` (back office), `api/v1/` (public API), `api/admin/v1/` (admin API), `webhooks/`, `auth/`. Plugin dispatchers: `admin/plugins/$pluginId`, `storefront/apps/$pluginId`.

**Route map** — the named export `routes` of [app/routes.js](app/routes.js) names every URL. It mirrors the file tree under `app/routes/`, and a node's leaves are its methods (`index`/`show` GET, `create`/`action` POST, `update` PATCH, `replace` PUT, `destroy` DELETE). Add a URL there first.

**Handlers**

- Each handler module (`.js`) default-exports `createController(routes.<node>, { middleware?, actions })`. Keep it thin: parse the request, call `app/core/*`, render a page or return a response.
- A route group's layout module (`_layout.js`, or `_public-layout.js` / `_signed-in-layout.js` under `admin/`) exports the group's `middleware` and its `controllers`; [app/router.js](app/router.js) maps them. `mapController` answers methods a controller lacks with `405` + `Allow`.
- Return error responses, never throw them.
- Pages render with `renderAdminPage` (`#/ui/admin/page.server.jsx`) or the storefront page helpers (`#/ui/storefront/page.server.jsx`); forms post back to the same URL (post/redirect/get, or a re-render with `actionData` and a `4xx` status).
- Route tests send requests through the whole router with `fetchApp` from `#/test/helpers/router.js`.

**File layout**

| Rule                                    | Example                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| Nested paths are directories            | `storefront/account/orders.js`, not `storefront/account.orders.js`                           |
| Only layout modules use a leading `_`   | `storefront/_layout.js`, `admin/_signed-in-layout.js`                                        |
| Index routes are plain `index.js`       | `admin/menus/index.js` (never `_index.js`)                                                   |
| Dynamic segments stay in the filename   | `webhooks/$provider.js`, `admin/products/$id.js`                                             |
| No `.server` in route or test filenames | `webhooks/$provider.test.js`. Put server-only helpers in `#/libs/*.server.js` or `app/core`. |

**Auth and errors**

Dual auth — admin/staff and customers are separate better-auth instances ([docs/auth.md](docs/auth.md)).

- **Admin pages** — `adminAuthMiddleware` from `#/libs/auth/admin/index.server.js`, applied by the signed-in admin group (`#/ui/admin/page.server.jsx`).
- **Admin API** — API keys (`adminApiKeyMiddleware`, `#/core/api-keys/middleware.server.js`), applied by its group.
- **Customer account pages** — the account group's middleware (`storefront/account/_layout.js`) redirects without a customer session; elsewhere use `customerAuthMiddleware` from `#/libs/auth/customer/index.server.js`.
- In a handler's `catch` block, call `handleError` from `#/libs/error/index.server.js` (logs + production alert via `#/libs/alerting/index.server.js`). It returns `dataWithStatus({ error, success: false }, status)`: render `.data` with `.init.status`.
- For background jobs or direct alerts, use `sendErrorAlert` / `sendAlertMessage` from `#/libs/alerting/index.server.js`.

## Themes and plugins

- **Themes** — `app/themes/<name>/` (manifest, components, i18n). See [docs/themes.md](docs/themes.md).
- **Plugins** — `app/plugins/<id>/` (manifest, hooks, blocks, admin routes). See [docs/plugins.md](docs/plugins.md).
- Inside themes/plugins, use relative imports for sibling modules; keep `#/…` for core app modules.
- Every theme and plugin `package.json` sets `"type": "module"`: Node runs extensions from source.
- Storefront locale is cookie-driven, not in URL paths (`app/core/i18n/`).

## Emails

- Shop transactional: `app/emails/shop/`.
- Auth: `app/emails/templates/`.
- Templates are `remix/component` components rendered to HTML (`#/emails/render.server.js`).
- Queue: `#/emails/job.server.js`.

## Database (`app/libs/db/`)

Drizzle ORM on SQLite (libsql) or Postgres, picked from `DATABASE_URL` ([docs/database.md](docs/database.md)).

- Query with `db` from `#/libs/db/index.server.js` and tables from `#/libs/db/schema/index.server.js`. Prefer relational queries (`db.query.<table>.findMany({ where, with })`); `countWhere`, `updateById`, `oneRow` and `whereOf` in `#/libs/db/` cover counts, Prisma-style updates and optional filters. Functions that join a transaction take a `tx` (`DatabaseOrTransaction`).
- Tests run against a real database: `resetDatabase()` from `#/test/helpers/db.js` and the row helpers in `#/test/helpers/rows.js`. Do not mock `#/libs/db`.

**Schema changes** (`app/libs/db/schema/tables.server.js`, `relations.server.js`) — complete these steps before finishing:

1. Generate the migration for both dialects: `npm run db:generate -- --name <descriptive_snake_case_name>`. Check the SQL in `db/migrations/sqlite/` and `db/migrations/postgres/` matches the intent.
2. Apply it locally: `npm run db:migrate`.
3. Run the tests on SQLite, and on Postgres when you can (`DATABASE_URL=postgresql://… npm run test`).

Do not ship schema changes without a migration, and never edit a migration that has shipped.
