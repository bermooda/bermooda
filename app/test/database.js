// app/test/database.js
// A real database for every test process. `app/test/global-setup.js` migrates
// a template once per run (`prepareTemplateDatabase`); each test file's
// process starts from a copy of it (`app/test/setup-database.js`, preloaded
// by `scripts/test.mjs`), so tests never share rows across files. On
// Postgres (DATABASE_URL=postgresql://…, as in CI) the copies are databases
// cloned from a template database; elsewhere they are SQLite files.

import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { sql } from 'drizzle-orm';
import pg from 'pg';

/** Set by the global setup for the test processes. */
const TEMPLATE_ENV = 'BERMOODA_TEST_DB_TEMPLATE';
const RUN_ENV = 'BERMOODA_TEST_DB_RUN';

/**
 * @param {string | undefined} url
 * @returns {url is string}
 */
function isPostgresUrl(url) {
  return /^postgres(ql)?:\/\//.test(url ?? '');
}

/**
 * @param {string} url
 * @param {string} database
 */
function withDatabase(url, database) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

/**
 * @param {string} url - any database on the server
 * @param {(client: pg.Client) => Promise<void>} run
 */
async function onServer(url, run) {
  const client = new pg.Client({
    connectionString: withDatabase(url, 'postgres'),
  });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}

/**
 * @param {string} url
 */
async function migrate(url) {
  const { createDb, closeDb } = await import('#/libs/db/client.server.js');
  const { migrateDatabase } = await import('#/libs/db/migrate/index.server.js');
  const provider = isPostgresUrl(url) ? 'postgresql' : 'sqlite';
  const db = createDb({ url, provider });
  try {
    await migrateDatabase(db, { provider });
    if (provider === 'sqlite') {
      // Copies take the main file only: move the WAL's pages into it.
      await db.run(sql`PRAGMA wal_checkpoint(TRUNCATE)`);
    }
  } finally {
    await closeDb(db);
  }
}

/**
 * Global setup: migrate the template the test processes copy, and tell them
 * where it is.
 */
export async function prepareTemplateDatabase() {
  const base = process.env.DATABASE_URL;
  const run = randomUUID().slice(0, 8);
  process.env[RUN_ENV] = run;

  if (isPostgresUrl(base)) {
    const template = `${new URL(base).pathname.slice(1)}_tpl_${run}`;
    await onServer(base, async (client) => {
      await client.query(`CREATE DATABASE "${template}"`);
    });
    await migrate(withDatabase(base, template));
    process.env[TEMPLATE_ENV] = withDatabase(base, template);
    return;
  }

  const dir = mkdtempSync(path.join(tmpdir(), `bermooda-test-${run}-`));
  const template = path.join(dir, 'template.db');
  await migrate(`file:${template}`);
  process.env[TEMPLATE_ENV] = template;
}

/**
 * Global teardown: remove the template and every copy of it.
 */
export async function dropTestDatabases() {
  const template = process.env[TEMPLATE_ENV];
  if (!template) return;
  if (isPostgresUrl(template)) {
    const name = new URL(template).pathname.slice(1);
    const prefix = name.replace(/_tpl_/, '_run_');
    await onServer(template, async (client) => {
      const { rows } = await client.query(
        `SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE $2`,
        [name, `${prefix}%`]
      );
      for (const { datname } of rows) {
        await client.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
      }
    });
    return;
  }
  rmSync(path.dirname(template), { recursive: true, force: true });
}

/**
 * A test process: point DATABASE_URL at a fresh copy of the template (or,
 * without the global setup, at a newly migrated database).
 */
export async function useTestDatabase() {
  const template = process.env[TEMPLATE_ENV];

  if (isPostgresUrl(template)) {
    const name = new URL(template).pathname.slice(1);
    const copy = `${name.replace(/_tpl_/, '_run_')}_${process.pid}`;
    await onServer(template, async (client) => {
      // Clones of one template can collide while another clone starts.
      for (let attempt = 0; ; attempt++) {
        try {
          await client.query(`CREATE DATABASE "${copy}" TEMPLATE "${name}"`);
          return;
        } catch (error) {
          if (attempt >= 20) throw error;
          await new Promise((resolve) =>
            setTimeout(resolve, 50 + attempt * 50)
          );
        }
      }
    });
    process.env.DATABASE_URL = withDatabase(template, copy);
    process.env.DATABASE_PROVIDER = 'postgresql';
    return;
  }

  if (template) {
    const copy = path.join(path.dirname(template), `${process.pid}.db`);
    copyFileSync(template, copy);
    process.env.DATABASE_URL = `file:${copy}`;
    process.env.DATABASE_PROVIDER = 'sqlite';
    process.on('exit', () => {
      for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${copy}${suffix}`, { force: true });
      }
    });
    return;
  }

  // Run without `scripts/test.mjs`: migrate a database of our own.
  const dir = mkdtempSync(path.join(tmpdir(), 'bermooda-test-'));
  const file = path.join(dir, 'test.db');
  await migrate(`file:${file}`);
  process.env.DATABASE_URL = `file:${file}`;
  process.env.DATABASE_PROVIDER = 'sqlite';
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
}
