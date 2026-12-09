// app/libs/db/migrate/index.server.js
// Applies the Drizzle migrations of the active dialect (`db/migrations/sqlite`
// or `db/migrations/postgres`), and takes over databases Prisma created.
//
// The first Drizzle migration (`*_baseline`) is the schema of bermooda's last
// Prisma migration (`LAST_PRISMA_MIGRATION`). A database Prisma created
// already has it: the baseline is recorded as applied there instead of run,
// and the migrations after it run as usual.

import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { sql } from 'drizzle-orm';

import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';

/** The last migration bermooda shipped under `prisma/migrations`. */
export const LAST_PRISMA_MIGRATION =
  '20261209101052_credential_account_id_is_user_id';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * @param {'sqlite' | 'postgresql'} provider
 * @returns {string}
 */
export function migrationsFolder(provider) {
  return path.join(
    ROOT,
    'db/migrations',
    provider === 'postgresql' ? 'postgres' : 'sqlite'
  );
}

/**
 * @param {any} db
 * @param {'sqlite' | 'postgresql'} provider
 * @param {import('drizzle-orm').SQL} query
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function rows(db, provider, query) {
  if (provider === 'postgresql') return (await db.execute(query)).rows;
  return db.all(query);
}

/**
 * @param {any} db
 * @param {'sqlite' | 'postgresql'} provider
 * @param {string} name
 * @param {string} [schema] - Postgres schema
 */
async function tableExists(db, provider, name, schema = 'public') {
  const found =
    provider === 'postgresql'
      ? await rows(
          db,
          provider,
          sql`SELECT 1 FROM information_schema.tables WHERE table_schema = ${schema} AND table_name = ${name}`
        )
      : await rows(
          db,
          provider,
          sql`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ${name}`
        );
  return found.length > 0;
}

/**
 * @param {'sqlite' | 'postgresql'} provider
 */
async function loadMigrator(provider) {
  const module =
    provider === 'postgresql'
      ? await import('drizzle-orm/node-postgres/migrator')
      : await import('drizzle-orm/libsql/migrator');
  return /** @type {(db: any, config: any) => Promise<unknown>} */ (
    module.migrate
  );
}

/**
 * How a database Prisma created stands, or `null` for one it did not.
 *
 * @param {any} db
 * @param {'sqlite' | 'postgresql'} provider
 * @returns {Promise<null | { history: 'migrate' | 'push' }>}
 */
export async function inspectPrismaDatabase(db, provider) {
  if (!(await tableExists(db, provider, 'User'))) return null;
  if (!(await tableExists(db, provider, '_prisma_migrations'))) {
    // `prisma db push` (the documented Postgres setup) keeps no history.
    return { history: 'push' };
  }
  const applied = await rows(
    db,
    provider,
    sql`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations`
  );
  const failed = applied.filter(
    (row) => row.finished_at == null && row.rolled_back_at == null
  );
  if (failed.length > 0) {
    throw new Error(
      `Prisma migration ${String(failed[0].migration_name)} did not finish. ` +
        'Resolve it with the previous bermooda version (`npx prisma migrate resolve`) before upgrading.'
    );
  }
  const done = applied.some(
    (row) =>
      row.migration_name === LAST_PRISMA_MIGRATION &&
      row.finished_at != null &&
      row.rolled_back_at == null
  );
  if (!done) {
    throw new Error(
      `This database is missing Prisma migrations up to ${LAST_PRISMA_MIGRATION}. ` +
        'Run `npx prisma migrate deploy` with the previous bermooda version (0.13), then migrate again.'
    );
  }
  return { history: 'migrate' };
}

/**
 * Records the baseline migration as applied, without running it.
 *
 * @param {any} db
 * @param {'sqlite' | 'postgresql'} provider
 */
async function recordBaseline(db, provider) {
  const folder = migrationsFolder(provider);
  const [baseline] = readdirSync(folder)
    .filter((name) => /^\d{14}_/.test(name))
    .sort();
  if (!baseline?.endsWith('_baseline')) {
    throw new Error(`No baseline migration in ${folder}`);
  }
  // Drizzle's `init` mode records a folder's single migration as applied.
  const only = mkdtempSync(path.join(tmpdir(), 'bermooda-baseline-'));
  try {
    cpSync(path.join(folder, baseline), path.join(only, baseline), {
      recursive: true,
    });
    const migrate = await loadMigrator(provider);
    const result = /** @type {any} */ (
      await migrate(db, { migrationsFolder: only, init: true })
    );
    if (result?.exitCode) {
      throw new Error(`Could not record the baseline (${result.exitCode})`);
    }
  } finally {
    rmSync(only, { recursive: true, force: true });
  }
}

/**
 * @param {any} db
 * @param {'sqlite' | 'postgresql'} provider
 */
async function hasDrizzleHistory(db, provider) {
  if (provider === 'postgresql') {
    if (!(await tableExists(db, provider, '__drizzle_migrations', 'drizzle'))) {
      return false;
    }
    return (
      (
        await rows(
          db,
          provider,
          sql`SELECT 1 FROM drizzle.__drizzle_migrations`
        )
      ).length > 0
    );
  }
  if (!(await tableExists(db, provider, '__drizzle_migrations'))) return false;
  return (
    (await rows(db, provider, sql`SELECT 1 FROM __drizzle_migrations`)).length >
    0
  );
}

/**
 * Bring the database up to date.
 *
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {{ provider?: 'sqlite' | 'postgresql', log?: (message: string) => void }} [options]
 * @returns {Promise<{ adopted: null | 'migrate' | 'push' }>} how a Prisma
 *   database was taken over, if one was
 */
export async function migrateDatabase(
  db,
  { provider = getDatabaseProvider(), log = () => {} } = {}
) {
  if (provider === 'sqlite') {
    // Readers do not block the writer. The mode is stored in the file.
    await db.run(sql`PRAGMA journal_mode = WAL`);
  }

  /** @type {null | 'migrate' | 'push'} */
  let adopted = null;
  if (!(await hasDrizzleHistory(db, provider))) {
    const prisma = await inspectPrismaDatabase(db, provider);
    if (prisma) {
      await recordBaseline(db, provider);
      adopted = prisma.history;
      log(
        `Adopted the database Prisma created (${prisma.history === 'push' ? 'db push' : 'migrations'}): baseline recorded as applied.`
      );
    }
  }

  const migrate = await loadMigrator(provider);
  await migrate(db, { migrationsFolder: migrationsFolder(provider) });
  return { adopted };
}
