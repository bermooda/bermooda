# Configuration

bermooda reads its settings from two places:

- **Environment variables**, from the process or from `.env` in the shop's folder. [`.env.example`](../.env.example) lists them; `npm run setup` copies it to `.env` with a random `BETTER_AUTH_SECRET`.
- **`bermooda.config.js`**, for the shop's address and email. See [below](#bermoodaconfigjs).

Restart the server after a change. Settings merchants edit (currency, taxes, plugins and their credentials) live in the admin instead.

## The check at startup

`server.js` checks the settings before it loads anything else and logs every problem at once, by name and never with the value.

- **In production** (`NODE_ENV=production`, which `npm start` and the Docker image set), the settings under **Stops a start** below end the process with exit code 1. Anything else is a warning, and the shop starts.
- **In development and tests** nothing is checked: the example values are enough to work on the shop.
- **With any other `NODE_ENV`**, or none, every problem is a warning, and so is `NODE_ENV` itself.

Migrations, the seed and the other scripts are not checked.

### Stops a start

| Setting               | When                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `BETTER_AUTH_SECRET`  | Not set, or an example value                                                                                             |
| `SETUP_TOKEN`         | The value from `.env.example`                                                                                            |
| `DATABASE_URL`        | Not set, in memory, in quotes, or neither a SQLite nor a `postgresql://` URL                                             |
| `DATABASE_PROVIDER`   | Names another database than `DATABASE_URL`                                                                               |
| `QUEUE_DATABASE_PATH` | In a folder that does not exist                                                                                          |
| `STRIPE_SECRET_KEY`   | Not set: the Stripe SDK does not load without a value. A shop that does not use Stripe keeps the one from `.env.example` |
| `baseUrl`             | Not set in `bermooda.config.js`, or not a full `http://` or `https://` address                                           |

Two more warnings need the database: the shop has no admin yet, and emails go to a mail server on the same machine because neither `email.smtp` nor an email plugin is set up.

### Docker

`docker run --env-file` keeps quotes as part of the value, so write `.env` without them. The image sets `NODE_ENV`, `PORT`, `DATABASE_URL` and `QUEUE_DATABASE_PATH`, with both databases under `/data`: mount a volume there, or the shop and its waiting jobs are gone with the container. An env file replaces these values, so take `DATABASE_URL` and `QUEUE_DATABASE_PATH` out of it.

## Environment variables

"Required" means in production. Everything else is optional.

### Server

| Variable                        | Purpose                                                                                                                                               | Default                         | Required |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------- |
| `NODE_ENV`                      | `production` or `development`. Set by `npm start`, `npm run dev:server` and the Docker image; set it yourself when you run `server.js` in another way | —                               | Yes      |
| `PORT`                          | Port the server listens on. In development also the port of the default `baseUrl`                                                                     | `3000`                          | No       |
| `HOST`                          | Address of the interface to listen on                                                                                                                 | All                             | No       |
| `TRUST_PROXY`                   | Number of reverse proxies in front of the app; `0` when clients connect directly. See [Behind a reverse proxy](../README.md#behind-a-reverse-proxy)   | `1`                             | No       |
| `WEBHOOK_ALLOWED_PRIVATE_HOSTS` | Hosts, separated by commas and without port, that outbound webhooks may reach although they are local or private                                      | None                            | No       |
| `LOG_LEVEL`                     | `trace`, `debug`, `info`, `warn`, `error`, `fatal` or `silent`                                                                                        | `info` (`debug` in development) | No       |
| `APP_HANDLE`                    | `name` on every log line                                                                                                                              | `bermooda`                      | No       |

### Databases

| Variable              | Purpose                                                                                                                 | Default                                 | Required      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------- |
| `DATABASE_URL`        | `file:/path/to/shop.db` for SQLite or a `postgresql://` URL. See [database.md](database.md), [postgres.md](postgres.md) | —                                       | Yes           |
| `DATABASE_PROVIDER`   | `sqlite` or `postgresql`, for a URL that does not tell                                                                  | From `DATABASE_URL`                     | No            |
| `QUEUE_DATABASE_PATH` | SQLite file for background jobs that wait (emails, webhooks, exports). Keep it on a disk that survives a restart        | `queue.db` in the folder of the process | In containers |

### Sign-in and setup

| Variable               | Purpose                                                                                                                                                                                                                                    | Default | Required |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | -------- |
| `BETTER_AUTH_SECRET`   | Signs login cookies and encrypts plugin passwords. At least 32 random characters (`openssl rand -hex 32`). Changing it signs everyone out, and plugin passwords have to be entered again                                                   | —       | Yes      |
| `GOOGLE_CLIENT_ID`     | Google sign-in, together with the secret. See [Google OAuth](../README.md#google-oauth-optional)                                                                                                                                           | —       | No       |
| `GOOGLE_CLIENT_SECRET` | Google sign-in                                                                                                                                                                                                                             | —       | No       |
| `SETUP_TOKEN`          | Protects the setup endpoints of the admin API ([api.md](api.md#setup-endpoints-no-api-key)). The form on `/admin` does not ask for it: while the shop has no admin, its first visitor can create one, so do that before the shop is public | —       | No       |
| `HEALTH_TOKEN`         | `GET /health` answers requests that send it as `X-Health-Token`. Without it, `/health` always redirects to `/404`                                                                                                                          | —       | No       |

### Payments, tax and shipping

| Variable                | Purpose                                                                                             | Default                            | Required       |
| ----------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------- |
| `STRIPE_SECRET_KEY`     | Stripe's secret key                                                                                 | —                                  | Yes, see above |
| `STRIPE_PUBLIC_KEY`     | Stripe's publishable key, for the card form at checkout                                             | —                                  | With Stripe    |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the Stripe webhook to `/webhooks/stripe`. Without a real one no event is accepted | —                                  | With Stripe    |
| `PAYPAL_CLIENT_ID`      | PayPal app                                                                                          | —                                  | With PayPal    |
| `PAYPAL_CLIENT_SECRET`  | PayPal app                                                                                          | —                                  | With PayPal    |
| `PAYPAL_WEBHOOK_ID`     | Id of the PayPal webhook to `/webhooks/paypal`. Without it production does not offer PayPal         | —                                  | With PayPal    |
| `PAYPAL_API_BASE`       | `https://api-m.paypal.com` for real payments                                                        | `https://api-m.sandbox.paypal.com` | With PayPal    |
| `KLARNA_API_KEY`        | Offers the Klarna stub, which takes no money: development only                                      | —                                  | No             |
| `TAXJAR_API_KEY`        | Offers the TaxJar stub, which uses the shop's own tax regions                                       | —                                  | No             |
| `CARRIER_API_KEY`       | Offers the carrier rates stub                                                                       | —                                  | No             |
| `CARRIER_LIVE_RATES`    | `true` makes the carrier stub use its live rates path                                               | —                                  | No             |

### Image storage

See [storage.md](storage.md).

| Variable             | Purpose                               | Default                           | Required    |
| -------------------- | ------------------------------------- | --------------------------------- | ----------- |
| `STORAGE_ENDPOINT`   | Address of the S3-compatible storage  | —                                 | For uploads |
| `STORAGE_REGION`     | Its region                            | `auto`                            | No          |
| `STORAGE_BUCKET`     | Bucket name                           | —                                 | For uploads |
| `STORAGE_ACCESS_KEY` | Access key ID                         | —                                 | For uploads |
| `STORAGE_SECRET_KEY` | Secret access key                     | —                                 | For uploads |
| `STORAGE_PUBLIC_URL` | Address shoppers load the images from | `STORAGE_ENDPOINT/STORAGE_BUCKET` | No          |

### Error alerts

| Variable                         | Purpose                                                      | Default    | Required     |
| -------------------------------- | ------------------------------------------------------------ | ---------- | ------------ |
| `ERROR_ALERTS_ENABLED`           | `false` turns alerts off. They are always off in development | `true`     | No           |
| `ERROR_ALERT_PROVIDER`           | Id of the provider that sends them                           | `telegram` | No           |
| `TELEGRAM_BOT_TOKEN`             | Bot that sends the alerts                                    | —          | For Telegram |
| `TELEGRAM_CHAT_ID`               | Chat that gets them                                          | —          | For Telegram |
| `TELEGRAM_NOTIFICATIONS_ENABLED` | `false` turns Telegram messages off                          | `true`     | No           |

### Plugins

| Variable                             | Purpose                                                                                                                                                         | Default | Required        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------- |
| `BERMOODA_EXTENSION_INSTALL_SCRIPTS` | Extensions whose dependencies may run npm install scripts: `1` for all, or a list such as `plugins/<slug>`. Read while installing. See [plugins.md](plugins.md) | None    | No              |
| `MEILISEARCH_HOST`                   | Address of the Meilisearch server. Read by the Meilisearch plugin                                                                                               | —       | With the plugin |
| `MEILISEARCH_API_KEY`                | Its API key                                                                                                                                                     | —       | With the plugin |

Other plugins keep their credentials in their settings in the admin.

### Seed and setup scripts

Read by `npm run seed`, `npm run cli:bootstrap` and `npm run cli:set-extensions`, not by the server. The seed also adds `BERMOODA_API_KEY`, the first admin API key, to `.env`; the CLI and the MCP server use it, not the shop.

| Variable                   | Purpose                                                      | Default                 | Required         |
| -------------------------- | ------------------------------------------------------------ | ----------------------- | ---------------- |
| `SEED_ADMIN_EMAIL`         | Email of the first admin                                     | `admin@bermooda.dev`    | No               |
| `SEED_ADMIN_PASSWORD`      | Password of the first admin                                  | A public example        | On a public shop |
| `SEED_SHOP_NAME`           | Name of the shop                                             | —                       | No               |
| `BERMOODA_MINIMAL_SEED`    | `1` creates the admin and the settings without demo products | —                       | No               |
| `BERMOODA_URL`             | Address of the shop in the MCP snippet the seed prints       | `http://localhost:3000` | No               |
| `BERMOODA_ACTIVE_THEME`    | Package id of the theme to activate                          | —                       | No               |
| `BERMOODA_ENABLED_PLUGINS` | Package ids of all plugins to enable, separated by commas    | —                       | No               |
| `BERMOODA_ENABLE_PLUGIN`   | Package id of one plugin to enable next to the others        | —                       | No               |

## `bermooda.config.js`

`npm run setup` and the CLI create it; [`bermooda.config.example.js`](../bermooda.config.example.js) shows the format.

| Setting             | Purpose                                                                                                                        | Default                                    | Required  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ | --------- |
| `baseUrl`           | The shop's public address, such as `https://shop.example.com`, without a path. Links in emails, the sitemap and sign-in use it | `http://localhost:PORT` outside production | Yes       |
| `email.fromNoReply` | Sender of the shop's emails, on a domain that may send them                                                                    | —                                          | For email |
| `email.smtp`        | Mail server, as [Nodemailer](https://nodemailer.com/smtp/) options or an `smtps://` URL. Not needed with an email plugin       | `localhost:587`                            | No        |
| `auth`              | Overrides of the cookie prefixes and sign-in paths. See [auth.md](auth.md)                                                     | —                                          | No        |

## Adding a variable

1. Read it from `process.env` where it is used.
2. Add a row above and, unless only scripts read it, a line to `.env.example`. `app/libs/config/environment.test.server.js` fails until both match the code.
3. When a missing or malformed value deserves a message at startup, add a check to `app/libs/config/environment.server.js`. Stop a start only when the shop would be unsafe or could not work.
