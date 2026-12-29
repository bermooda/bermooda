# Database

bermooda keeps its data in **SQLite** (local development, small shops) or **PostgreSQL**, through [Drizzle ORM](https://orm.drizzle.team) 1.0. One schema and one set of queries serve both; `DATABASE_URL` picks the database ([postgres.md](postgres.md)).

## Layout

| Path                                               | What                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `app/libs/db/index.server.js`                      | `db`, the shared client                                                                          |
| `app/libs/db/client.server.js`                     | `createDb()` / `closeDb()`: libsql for a SQLite file, node-postgres for Postgres                 |
| `app/libs/db/schema/tables.server.js`              | Every table, once for both dialects (`defineTables(kit)`; the kit supplies dialect column types) |
| `app/libs/db/schema/relations.server.js`           | Relations for relational queries (`with`, relation filters)                                      |
| `app/libs/db/schema/index.server.js`               | The tables for the active dialect: `import { Product } from '#/libs/db/schema/index.server.js'`  |
| `app/libs/db/migrate/index.server.js`              | Applies migrations, and takes over a database Prisma created (bermooda 0.13 and older)           |
| `db/migrations/sqlite/`, `db/migrations/postgres/` | The migrations, one folder per dialect                                                           |
| `db/seed.js`                                       | Demo data: `npm run seed` (`BERMOODA_MINIMAL_SEED=1` for the admin user and settings only)       |

## Querying

Prefer relational queries; reach for the query builder for aggregates and writes.

```js
import { eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { Product } from '#/libs/db/schema/index.server.js';

const products = await db.query.product.findMany({
  where: { publishedAt: { isNotNull: true }, categories: { categoryId } },
  with: { variants: { with: { prices: true }, limit: 1 } },
  orderBy: { position: 'asc' },
  limit: 20,
});

await db.update(Product).set({ position: 2 }).where(eq(Product.id, id));
```

- A relational `where` rejects `undefined` and `null` values: build optional filters with `whereOf()` from `#/libs/db/filters/index.server.js`, which drops `undefined` and turns `null` into `IS NULL`.
- Text search with Prisma's semantics on both databases: `containsFilter()`, `equalsFilter()` (and `containsCondition()` for the query builder). They are case-insensitive (`ILIKE` on Postgres, `LIKE` on SQLite). As with Prisma, `%` and `_` in the value are wildcards.
- `countWhere('product', where)` from `#/libs/db/count/index.server.js` counts the rows a relational `where` matches, relation filters included.
- `updateById(Table, id, values)` from `#/libs/db/update/index.server.js` updates one row and fails with `DB_RECORD_NOT_FOUND` when it is missing; `oneRow(rows)` from `#/libs/db/errors/index.server.js` does the same for a `.returning()` result.
- `databaseErrorCode(error)` maps driver errors to `DB_UNIQUE_VIOLATION`, `DB_FOREIGN_KEY_VIOLATION` and `DB_RECORD_NOT_FOUND`.
- Transactions: `db.transaction(async (tx) => …)`. Functions that can join one take a `tx` (`import('#/libs/db/client.server.js').DatabaseOrTransaction`) and default to `db`.
- A transaction that reads a value and writes one based on it (a balance, stock) first locks the row: `lockRows(tx, Table, ids)` from `#/libs/db/lock/index.server.js`. Lock product variants, then discounts, customers and gift cards. Where one statement can do both, prefer a conditional update and check that `.returning()` has a row.
- Keep transactions short, and use only `tx` inside one: on Postgres `db` takes a second connection of the pool, on SQLite a write through `db` fails while the transaction is open. SQLite has one writer at a time, so writes and transactions of a process take turns (`app/libs/db/write-queue/`).

## Migrations

| Task                     | Command                                         |
| ------------------------ | ----------------------------------------------- |
| Apply pending migrations | `npm run db:migrate` (safe on every deploy)     |
| Create a migration       | `npm run db:generate -- --name <snake_case>`    |
| Hand-written migration   | `npm run db:generate -- --name <name> --custom` |

A schema change edits `tables.server.js` (and `relations.server.js` for new relations), then runs `npm run db:generate`, which writes the migration for **both** dialects with drizzle-kit. Review both SQL files before committing, and never change a migration that has shipped: write a new one.

`npm run db:migrate` records applied migrations in `__drizzle_migrations` (SQLite) or `drizzle.__drizzle_migrations` (Postgres).

### Upgrading a database Prisma created

The first migration (`*_baseline`) creates the schema bermooda 0.13 had. On a database Prisma created, `npm run db:migrate` records the baseline as applied instead of running it, then applies the newer migrations:

- With Prisma migration history (`_prisma_migrations`), every Prisma migration must have finished and the last one must be `20261209101052_credential_account_id_is_user_id` (bermooda 0.13). Otherwise the command stops and says what to do: run `npx prisma migrate deploy` with bermooda 0.13 first.
- Without history (a Postgres database set up with `prisma db push`), the schema is taken as the 0.13 one.
