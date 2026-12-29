# bermooda

> **Beta:** bermooda is currently in active beta development. APIs, schemas, and CLI behavior may change before a stable 1.0 release.

**Own your ecommerce stack.** bermooda is an open-source ecommerce platform that runs as a single deployable app: themed storefront, merchant admin, and REST API—together.

Clone it, scaffold a shop in minutes, and ship real catalog, cart, checkout, orders, and staff tools without bolting together a half-dozen SaaS products. Domain logic lives in one place (`app/core/*`), so you can read, change, and extend the engine like any other Node app.

If you want a full shop you can fork, understand, and grow—welcome.

## Why engineers try it

- **One service, three surfaces** — storefront, admin, and public/admin REST APIs in a single app on [Remix v3](https://github.com/remix-run/remix)
- **Real commerce primitives** — catalog, cart, checkout, payments, shipping, customers, discounts, inventory, and more under `app/core/*`
- **Themes & plugins** — swap storefront UI under `app/themes/*`; extend behavior with hook-based plugins under `app/plugins/*`
- **Local-first** — SQLite for development, PostgreSQL when you need it; no Docker or external DB required to start
- **CLI-first setup** — `bermooda install` scaffolds deps, env, database, admin user, and store name for you

## Stack

| Layer         | Choice                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------- |
| Runtime       | Node.js ≥ 24.3                                                                           |
| App framework | [Remix v3](https://github.com/remix-run/remix) (`remix/router`, server-rendered pages)   |
| UI            | `remix/component` (islands for interactivity), Tailwind CSS                              |
| Build         | None for code (Node runs it from source); Tailwind CLI for the stylesheet                |
| Data          | Drizzle ORM · SQLite (local) · PostgreSQL (production-ready)                             |
| Auth          | [better-auth](https://www.better-auth.com/) (separate admin/staff and customer sessions) |
| Payments      | Stripe                                                                                   |
| Email         | Nodemailer (SMTP) by default, provider plugins (Resend, …); `remix/component` templates  |
| Deploy        | Plain Node / Docker                                                                      |
| Quality       | Node test runner (`node --test`), oxlint, oxfmt                                          |

## Quick start (recommended)

Scaffold a shop with the global CLI:

```bash
npm i -g @bermooda/cli@latest

bermooda install --local --dir ./my-shop -y \
  --admin-email admin@example.com \
  --admin-password 'TestPass123!' \
  --store-name 'Demo Shop'

cd my-shop
bermooda dev
```

Open [http://localhost:3000](http://localhost:3000). Admin is typically at `/admin`.

### Install the CLI

```bash
npm i -g @bermooda/cli@latest
```

Requires **Node.js ≥ 24.3**. After install, the `bermooda` binary is available globally.

### CLI commands (overview)

| Command                                | What it does                                                         |
| -------------------------------------- | -------------------------------------------------------------------- |
| `bermooda install [--local\|--server]` | Download app, install deps, configure env & DB, create admin + store |
| `bermooda dev`                         | Start the dev server (no 1Password wrapper)                          |
| `bermooda start`                       | Run production server (builds if needed)                             |
| `bermooda update`                      | Update the shop to the latest app version                            |
| `bermooda plugin …`                    | Add / update / remove / list plugins                                 |
| `bermooda theme …`                     | Add / update / remove / list themes                                  |
| `bermooda version`                     | Show CLI and shop versions                                           |
| `bermooda upgrade`                     | Upgrade the CLI itself                                               |
| `bermooda help [command]`              | Built-in help                                                        |

**Full command reference, flags, and design notes:** see the [@bermooda/cli README](https://github.com/bermooda/cli#readme) and [DESIGN.md](https://github.com/bermooda/cli/blob/main/DESIGN.md). In-repo product checklist: [docs/cli-specs.md](docs/cli-specs.md).

Offline install from a local checkout of this repo:

```bash
bermooda install --local --source /path/to/bermooda --dir ./my-shop -y \
  --admin-email admin@example.com \
  --admin-password 'TestPass123!' \
  --store-name 'Demo Shop'
```

## Working from this repository

Useful if you are contributing to the platform itself:

```bash
npm install
npm run setup          # .env + config + db:migrate + default theme
npm run seed           # optional demo catalog + admin
```

### Development

```bash
# Default local script (wraps env with 1Password CLI if you use it):
npm run dev

# Plain env file (no 1Password):
npm run dev:server     # PORT=4000 npm run dev:server for another port
# or, with the CLI installed:
bermooda dev
```

App: [http://localhost:3000](http://localhost:3000)

### Common scripts

| Task                   | Command                                |
| ---------------------- | -------------------------------------- |
| Full local setup       | `npm run setup`                        |
| Seed demo data         | `npm run seed`                         |
| Install default theme  | `npm run extensions:install`           |
| Install extension deps | `npm run extensions:install-deps`      |
| Tests                  | `npm run test`                         |
| Lint                   | `npm run lint`                         |
| Format                 | `npm run fmt`                          |
| Production build       | `npm run build`                        |
| New migration          | `npm run db:generate -- --name <name>` |
| Apply migrations       | `npm run db:migrate`                   |

Reset local SQLite: delete `db/dev.db` and re-run `npm run setup`.

## Architecture (at a glance)

```
app/
  core/       # Domain workflows (catalog, cart, orders, payments, …)
  libs/       # Infrastructure (auth, database, queue, alerting, SDKs)
  routes/     # Storefront, admin, API, webhooks, auth
  themes/     # Storefront themes (active theme renders the shop)
  plugins/    # Hook-based extensions (blocks, admin pages, providers)
  ui/         # Page shell, admin pages, UI kit and islands
  emails/     # Transactional email templates (remix/component)
```

- **Routes** stay thin: handlers parse the request, call `app/core/*`, and render a page or return a response.
- **Themes** receive data via props; they do not import server core modules.
- **Plugins** register hooks, providers, and optional admin/storefront UI.

Deeper reading:

- [docs/configuration.md](docs/configuration.md) — every setting and the startup check
- [docs/themes.md](docs/themes.md) — storefront themes
- [docs/plugins.md](docs/plugins.md) — plugin system
- [docs/api.md](docs/api.md) — public & admin REST API
- [docs/auth.md](docs/auth.md) — dual admin / customer auth
- [docs/background-jobs.md](docs/background-jobs.md) — queue, scheduled jobs, data retention, shutdown
- [docs/customer-data.md](docs/customer-data.md) — exporting and erasing a customer's data
- [docs/testing.md](docs/testing.md) — tests on Node's test runner
- [docs/upgrading/remix-v3.md](docs/upgrading/remix-v3.md) — upgrade notes for the move to Remix v3 and Drizzle

## Configuration

Copy [`.env.example`](.env.example) to `.env` (or run `npm run setup`, which creates it when missing). The example values are enough for development; wire real keys when you need payments, email, OAuth, or object storage. In production the server checks its settings at startup: it logs what is missing or still an example value, and does not start on settings that are unsafe or cannot work.

[docs/configuration.md](docs/configuration.md) describes every setting.

Notable variables:

| Variable                                    | Purpose                                                     |
| ------------------------------------------- | ----------------------------------------------------------- |
| `DATABASE_URL`                              | SQLite (`file:./db/dev.db`) or PostgreSQL connection string |
| `BETTER_AUTH_SECRET`                        | Auth secret; also encrypts plugin password settings at rest |
| `STRIPE_*`                                  | Payments                                                    |
| `PAYPAL_*`                                  | Optional PayPal payments, including the webhook id          |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth                                       |
| `STORAGE_*`                                 | S3-compatible object storage (AWS S3, MinIO, R2, etc.)      |

### Google OAuth (optional)

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/)
2. Create OAuth client credentials (Web application)
3. Authorized redirect URIs:
   - Development: `http://localhost:3000/auth/callback/google`
   - Production: `https://your-domain/auth/callback/google`
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`

## Production

### Build

```bash
npm run build
npm start   # or: bermooda start
```

`npm run build` installs extension dependencies and builds the stylesheet (`build/styles/app.css`); there is no code bundle.

`npm start` runs `server.js` with Node (≥ 24.3) from source: `app/`, `bermooda.config.js` and the installed themes and plugins (with their `node_modules`). The server serves `public/` and compiles browser modules on request (`/_assets`). Deploy the whole checkout, not only `build/`. `.env` is read when present.

### Docker

```bash
docker build -t bermooda .

# With an env file (values without quotes) and both SQLite files on a volume:
docker run -p 3000:3000 --env-file .env -v bermooda-data:/data \
  -e DATABASE_URL=file:/data/sqlite.db \
  -e QUEUE_DATABASE_PATH=/data/queue.db bermooda
```

### Behind a reverse proxy

Production deployments usually sit behind a TLS-terminating proxy or load balancer:

- Set `TRUST_PROXY` to the number of proxies in front of the app (default `1`). Rate limits use the client IP the outermost trusted proxy appended to `X-Forwarded-For`, so clients can't dodge them by sending their own header. Without a proxy, set `TRUST_PROXY=0`: rate limits then key on the socket address.
- Forward the original `Host` header (for nginx, `proxy_set_header Host $host;`). Sales-channel domains and absolute SEO URLs (canonical, hreflang, sitemap, robots.txt) use it. `X-Forwarded-Host` and `X-Forwarded-Proto` are ignored, and the URL scheme comes from `baseUrl` in `bermooda.config.js`.
- The app sends its own security headers (`X-Content-Type-Options`, `Referrer-Policy`, a report-only `Content-Security-Policy` on pages, and `X-Frame-Options` and `frame-ancestors` for the admin, account, cart, checkout and order pages); with an `https://` `baseUrl` it also sends `Strict-Transport-Security` (one year, this host only). Don't add the same headers in the proxy.
- Pages are `Cache-Control: private`: each carries a per-request CSP nonce, so a CDN or proxy cache must not store them for other visitors. Browsers report CSP violations to `POST /csp-reports`; let it through to the app.

See [docs/storage.md](docs/storage.md) and [docs/postgres.md](docs/postgres.md) when you move beyond local SQLite.

## Contributing

Issues and PRs that improve the commerce core, themes, plugins, docs, or DX are welcome. Prefer small, focused changes that match patterns in nearby files. Project conventions live in [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md).

```bash
npm run test
npm run lint
```
