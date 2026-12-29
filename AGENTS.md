## Releases and commit messages

Publishing is automated by
[release-please](https://github.com/googleapis/release-please) on every push to
`master` (see `.github/workflows/publish.yml`, `release-please-config.json`, and
`.release-please-manifest.json`). **Commit subjects and PR titles must use
[Conventional Commits](https://www.conventionalcommits.org/)** so the correct
semver bump (or no release) is chosen.

| Type                                                        | Release (while < 1.0)       |
| ----------------------------------------------------------- | --------------------------- |
| `feat`                                                      | minor                       |
| `fix`, `perf`, `revert`                                     | patch                       |
| `feat!` / `fix!` / `BREAKING CHANGE:`                       | **not allowed** (see below) |
| `docs`, `style`, `chore`, `refactor`, `test`, `build`, `ci` | none                        |

**Pre-1.0 rule.** bermooda is not at v1 yet. Do **not** mark commits or PR
titles as breaking (`!` or a `BREAKING CHANGE:` footer), even for breaking
changes such as the Remix v3 migration. Use `feat`/`fix`/`refactor`, and
describe the break in the PR body and the upgrade notes in `docs/`.
`release-please-config.json` sets `bump-minor-pre-major: true` as a safety net,
so a stray breaking marker bumps the minor version, never to 1.0.0. Version
1.0.0 is a deliberate decision, made with a `Release-As: 1.0.0` footer.

Flow: releasable commits on `master` open/update a Release Please PR (version
bump + `CHANGELOG.md`). Merging that PR creates the GitHub release/tag and
publishes to npm via OIDC trusted publishing in the same workflow.

Do **not** bump `package.json` `"version"`, run `npm version`, or push `v*` tags
by hand — release-please owns releases. Squash-merge PR titles must also be
Conventional Commits. See
[`.cursor/rules/conventional-commits.mdc`](.cursor/rules/conventional-commits.mdc).

## Cursor Cloud specific instructions

### Overview

bermooda is an open-source ecommerce platform built with Drizzle ORM on SQLite (or Postgres) and served by a Remix v3 server (`server.js`, `remix/router`, UI in `remix/component`). It is a single-service monolith — no Docker, no external database server needed for development. One app serves the themed storefront, merchant admin, and REST API. Requires Node ≥ 24.3.

**Remix v3:** there is no React, React Router or Vite ([migration plan](docs/superpowers/plans/2026-12-03-remix-v3-migration.md); Phases 0–7 are done, its close-out lists what is left). Read the installed version's docs in `node_modules/remix/INDEX.md` and `node_modules/remix/guides/`. Shop-facing changes get a note in [docs/upgrading/remix-v3.md](docs/upgrading/remix-v3.md). See [CLAUDE.md](CLAUDE.md#remix-v3).

### Cloud Agent environment

The checked-in [`.cursor/environment.json`](.cursor/environment.json) configures the Cloud Agent install step. On each agent startup, Cursor runs [`.cursor/cloud-agent-install.sh`](.cursor/cloud-agent-install.sh), which:

1. Runs `npm install`.
2. Runs `npm run setup` (creates `.env` / `bermooda.config.js` when missing, `db:migrate`, default theme install).

The install script is idempotent and safe to run repeatedly. To reset the local database, delete `db/dev.db` and re-run `npm run setup`.

**Themes are not bundled in the repo.** `npm run setup` creates `.env` from `.env.example` when missing, ensures config, runs `npm run db:migrate`, then installs the default theme (`@bermooda/theme-default`) from a sibling checkout (`../theme-default`) or npm pack into `app/themes/default/`, installs that theme's npm dependencies, and sets `activeTheme` when `DATABASE_URL` is available. It does not install plugins. Re-run `npm run extensions:install` after pulling new theme code. To only (re)install nested deps for extensions already on disk: `npm run extensions:install-deps`.

**Architecture layers:**

- `app/libs/*` = infrastructure (auth, db clients, queue, SDK wrappers, alerting)
- `app/core/*` = domain layer (catalog, cart, orders, payments, shipping, customers, etc.)
- `app/routes/*` = route handlers (Remix controllers: storefront, admin, API, webhooks, auth); `app/routes.js` is the route map, `app/router.js` maps it
- `app/ui/*` = Remix UI: page rendering, the admin pages, islands and the UI kit (`app/ui/public/`)
- `app/themes/*` = storefront theme components (active theme renders the shop)
- `app/plugins/*` = hook-based extensions (blocks, admin pages, providers)

**Do not add new ecommerce domain code under `app/services`.** Use `app/core/*` instead. See [.cursor/rules/ecommerce-architecture.mdc](.cursor/rules/ecommerce-architecture.mdc).

**Further docs:** [docs/improvement-plan.md](docs/improvement-plan.md) (the standing list of improvement areas, one per pass, with a progress log), [docs/auth.md](docs/auth.md) (dual admin/customer auth), [docs/themes.md](docs/themes.md), [docs/plugins.md](docs/plugins.md), [docs/i18n.md](docs/i18n.md), [docs/api.md](docs/api.md).

### Running the dev server

The `npm run dev` script wraps with `op run` (1Password CLI), which is **not** available in Cloud Agent environments. Start the dev server directly:

```
npm run dev:server
```

It runs `server.js` under `remix/node-hmr` (`scripts/dev.mjs`) and the Tailwind CLI in `--watch`: edits to server modules (routes, `app/core`, `app/libs`, `app/ui`, `bermooda.config.js`, …) restart the server, and the asset server recompiles browser modules (`public/` folders) on the next request. `.env` is loaded with Node's `--env-file-if-exists`.

Port comes from `PORT` (default `3000`, `resolveDevPort` in `#/libs/config/port`) — set `PORT=4000` to change it. A busy port fails instead of silently binding another one.

A `.env` file must exist in the repo root (see `.env.example`). `npm run setup` creates it from the example when missing. Placeholder values are fine for basic local development — the app starts and serves pages without real API keys for Stripe, etc. Transactional email defaults to built-in Nodemailer (SMTP via `email.smtp` in `bermooda.config.js`; Nodemailer defaults when omitted). [docs/configuration.md](docs/configuration.md) describes every setting; add new environment variables there and to `.env.example`.

`bermooda.config.js` is gitignored and created by `npm run setup` (copies `bermooda.config.example.js`) or by `bermooda install`. Production requires `baseUrl` in that file.

### Key commands

| Task                   | Command                                             |
| ---------------------- | --------------------------------------------------- |
| Install deps           | `npm install`                                       |
| Full local setup       | `npm run setup` (`.env` + config + migrate + theme) |
| Install default theme  | `npm run extensions:install`                        |
| Install extension deps | `npm run extensions:install-deps`                   |
| Dev server             | `npm run dev:server`                                |
| Production server      | `npm run build && npm start`                        |
| Lint                   | `npm run lint` (oxlint + oxfmt --check)             |
| Format                 | `npm run fmt`                                       |
| Build                  | `npm run build`                                     |
| Remix page stylesheet  | `npm run build:css` (also run by `build`)           |
| UI kit visual tests    | `npm run visual:ui -- check` (dev server running)   |
| UI kit icons           | `npm run icons:generate` (`--check` to compare)     |
| Tests                  | `npm run test`                                      |
| New migration          | `npm run db:generate -- --name <name>`              |
| Apply migrations       | `npm run db:migrate`                                |
| Demo data              | `npm run seed`                                      |
| Set extension settings | `npm run cli:set-extensions`                        |

### Non-obvious notes

- **Tests** run on Node's test runner ([docs/testing.md](docs/testing.md)): `npm run test` (`scripts/test.mjs`: `node --test`, JSX through `remix/node-tsx` and the root `tsconfig.json`, `app/test/global-setup.js`); `npm run test -- <paths>` narrows it; `npm run test:coverage` checks the `app/core` thresholds. Use `node:test` and `remix/assert`, with `#/test/helpers/mock.js` and `#/test/helpers/expect.js` for Vitest-style mocks and matchers.
- The SQLite database file is created at `db/dev.db` (the `.env.example` `DATABASE_URL`) on first `npm run db:migrate`. Delete it and re-run `npm run setup` to reset. Migrations live in `db/migrations/{sqlite,postgres}/`; see [docs/database.md](docs/database.md).
- Tests use a real database: the global setup migrates a template SQLite file (or Postgres database for a `postgresql://` `DATABASE_URL`) and each test file gets its own copy.
- Lint exit code 1 from pre-existing oxfmt formatting warnings is expected and not a sign of breakage.
- The `#/*` import alias maps to `./app/*` through `package.json` `"imports"`, and imports name their file (extension included), so Node resolves the shop's code natively. The hooks in `scripts/node-loader/` only resolve installed themes' and plugins' `#/…` and extensionless imports (Node resolves an extension's `#` imports against its own `package.json`). The server discovers themes, plugins and message catalogs at runtime (`#/core/extensions/discovery.server`, `fs` + `import()`); do not use `import.meta.glob`.
- Inside `app/themes/<slug>/` and `app/plugins/<slug>/`, use relative imports for sibling modules; keep `#/…` for core app modules. Oxlint enforces this via `no-restricted-imports` overrides.
- **Alerting:** use `sendErrorAlert` / `sendAlertMessage` from `#/libs/alerting/index.server.js` for production errors and ops notifications; route handlers use `handleError` from `#/libs/error/index.server.js`. Default provider is Telegram (`ERROR_ALERT_PROVIDER=telegram`). Do not call `sendTelegramError` / `sendTelegramMessage` in new code. See [.cursor/rules/alerting.mdc](.cursor/rules/alerting.mdc).
- **Emails:** shop transactional templates in `app/emails/shop/`; auth templates in `app/emails/templates/`. Optional email transports are external plugins (`@bermooda/plugin-resend`, `@bermooda/plugin-sendgrid`, `@bermooda/plugin-aws-ses`) activated under Admin → Plugins — see [.cursor/rules/email-providers.mdc](.cursor/rules/email-providers.mdc).
- **Extensions:** `app/themes/` and `app/plugins/` are empty in the repo and gitignored. `npm run setup` (or `npm run extensions:install`) installs the default theme from a sibling checkout or npm — not plugins. `npm run build` runs `prebuild` → `extensions:install-deps` so nested deps exist. Extensions run from source at runtime with their own nested `node_modules`, so every theme and plugin `package.json` must set `"type": "module"`.
- **Locale:** storefront locale is cookie-driven, not in URL paths.
- **Styles:** Tailwind v4 is not supported by `remix/assets`, so the Tailwind CLI builds `app/styles/app.css` into `build/styles/app.css` (`npm run build:css`; `npm run dev:server` keeps it in `--watch`). The asset server serves it at `/_assets/styles/app.css`.
