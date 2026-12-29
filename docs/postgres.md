# Postgres deployment

bermooda defaults to **SQLite** for local development (`DATABASE_URL=file:./db/dev.db`). Production and CI can run on **PostgreSQL** with the same schema and application code ([database.md](database.md)).

## Environment variables

| Variable            | Default            | Description                                    |
| ------------------- | ------------------ | ---------------------------------------------- |
| `DATABASE_URL`      | `file:./db/dev.db` | SQLite file path or Postgres connection string |
| `DATABASE_PROVIDER` | inferred from URL  | Optional override: `sqlite` or `postgresql`    |

Examples:

```bash
# Local SQLite (default)
DATABASE_URL=file:./db/dev.db

# Postgres
DATABASE_URL=postgresql://user:pass@localhost:5432/bermooda
```

[configuration.md](configuration.md) lists every setting of the shop.

## Application wiring

- `#/libs/db/client.server.js` connects with libsql for SQLite or node-postgres (`pg`) for Postgres.
- The schema (`#/libs/db/schema/index.server.js`) uses the column types of the active dialect, and each dialect has its own migrations under `db/migrations/`.
- Better Auth uses the matching Drizzle adapter provider via `getBetterAuthProvider()` from `#/libs/db/provider/index.server.js`.
- Case-insensitive filters use `#/libs/db/filters/index.server.js` so queries behave the same on both engines (`ILIKE` on Postgres, `LIKE` on SQLite).

## Setting up a Postgres database

Create the database, then apply the migrations:

```bash
DATABASE_URL="postgresql://user:pass@host:5432/bermooda" npm run db:migrate
```

Run the same command on every deploy; it applies only what is new. A database set up with `prisma db push` (bermooda 0.13 and older) is taken over on the first run ([database.md](database.md#upgrading-a-database-prisma-created)).

The tests run on Postgres when `DATABASE_URL` is a `postgresql://` URL: they create a template database next to it and one copy per test file, and drop them afterwards.

## Local Postgres (optional)

If you prefer Postgres locally, start a database and point `DATABASE_URL` at it. Keep `QUEUE_DATABASE_PATH` on SQLite unless you migrate the LiteQuu queue separately.

## Single-shop platform (not multi-tenant)

bermooda is a **single-shop** deployment: one database, one merchant back office, one catalog. It is **not** a multi-tenant SaaS schema. **Sales channels** (`salesChannelId` on cart/checkout/catalog) are storefront/channel surfaces for the same shop — they are **not** tenants, separate databases, or isolated merchant accounts.
