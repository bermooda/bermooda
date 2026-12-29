// Covers migrateDatabase: new databases, and taking over the ones Prisma
// created (with migrations or with `db push`). Each case uses its own SQLite
// file, not the test process's database.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { sql } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { closeDb, createDb } from '#/libs/db/client.server.js';
import {
  LAST_PRISMA_MIGRATION,
  migrateDatabase,
  migrationsFolder,
} from '#/libs/db/migrate/index.server.js';

const files = [];
const dbs = [];

after(async () => {
  for (const db of dbs) await closeDb(db);
  for (const file of files) {
    for (const suffix of ['', '-wal', '-shm']) {
      rmSync(`${file}${suffix}`, { force: true });
    }
  }
});

function newDb() {
  const file = path.join(
    tmpdir(),
    `bermooda-migrate-${process.pid}-${files.length}.db`
  );
  files.push(file);
  const db = createDb({ url: `file:${file}`, provider: 'sqlite' });
  dbs.push(db);
  return db;
}

/** The baseline's SQL, as Prisma left the schema. */
function baselineSql() {
  const folder = migrationsFolder('sqlite');
  const [baseline] = readdirSync(folder).sort();
  return readFileSync(path.join(folder, baseline, 'migration.sql'), 'utf8')
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/** A database as `prisma migrate deploy` left it. */
async function prismaDatabase(
  db,
  { lastMigration = LAST_PRISMA_MIGRATION, finished = true } = {}
) {
  for (const statement of baselineSql()) await db.run(sql.raw(statement));
  await db.run(sql`CREATE TABLE "_prisma_migrations" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "checksum" TEXT NOT NULL,
    "finished_at" DATETIME,
    "migration_name" TEXT NOT NULL,
    "logs" TEXT,
    "rolled_back_at" DATETIME,
    "started_at" DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count" INTEGER UNSIGNED NOT NULL DEFAULT 0
  )`);
  await db.run(sql`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name")
    VALUES ('1', 'x', '2026-01-01', '20260504023159_0000_init'),
           ('2', 'x', ${finished ? '2026-01-02' : null}, ${lastMigration})`);
}

/** The names of every migration, oldest first. */
function allMigrations() {
  return readdirSync(migrationsFolder('sqlite')).sort();
}

async function recorded(db) {
  return (await db.all(sql`SELECT name FROM __drizzle_migrations`)).map(
    (row) => row.name
  );
}

describe('migrateDatabase', () => {
  it('creates the schema of a new database', async () => {
    const db = newDb();
    expect(await migrateDatabase(db, { provider: 'sqlite' })).toEqual({
      adopted: null,
    });
    expect(await recorded(db)).toEqual(allMigrations());
    await db.run(
      sql`INSERT INTO "Setting" ("id", "key", "value", "updatedAt") VALUES ('s1', 'k', 'v', '2026-01-01')`
    );
    // A second run has nothing to do.
    await migrateDatabase(db, { provider: 'sqlite' });
    expect(await recorded(db)).toEqual(allMigrations());
  });

  it('takes over a database Prisma migrated, keeping its rows', async () => {
    const db = newDb();
    await prismaDatabase(db);
    await db.run(
      sql`INSERT INTO "Setting" ("id", "key", "value", "updatedAt") VALUES ('s1', 'k', 'v', '2026-01-01')`
    );
    const messages = [];
    expect(
      await migrateDatabase(db, {
        provider: 'sqlite',
        log: (message) => messages.push(message),
      })
    ).toEqual({ adopted: 'migrate' });
    expect((await recorded(db))[0]).toMatch(/_baseline$/);
    expect(messages.length).toBe(1);
    expect(await db.all(sql`SELECT "key" FROM "Setting"`)).toEqual([
      { key: 'k' },
    ]);
  });

  it('takes over a database `prisma db push` created', async () => {
    const db = newDb();
    for (const statement of baselineSql()) await db.run(sql.raw(statement));
    expect(await migrateDatabase(db, { provider: 'sqlite' })).toEqual({
      adopted: 'push',
    });
  });

  it('refuses a database missing the last Prisma migrations', async () => {
    const db = newDb();
    await prismaDatabase(db, { lastMigration: '20261208025308_older' });
    await expect(migrateDatabase(db, { provider: 'sqlite' })).rejects.toThrow(
      /missing Prisma migrations/
    );
    expect(
      await db.all(
        sql`SELECT name FROM sqlite_master WHERE name = '__drizzle_migrations'`
      )
    ).toEqual([]);
  });

  it('refuses a database with an unfinished Prisma migration', async () => {
    const db = newDb();
    await prismaDatabase(db, { finished: false });
    await expect(migrateDatabase(db, { provider: 'sqlite' })).rejects.toThrow(
      /did not finish/
    );
  });
});
