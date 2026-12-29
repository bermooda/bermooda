// app/libs/db/client.server.js
// The Drizzle client for DATABASE_URL: libsql for a SQLite file, node-postgres
// for Postgres (`#/libs/db/provider/index.server.js`).

import { createClient } from '@libsql/client';
import { drizzle as drizzleLibsql } from 'drizzle-orm/libsql';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';
import { relations } from '#/libs/db/schema/index.server.js';
import { queueWrites } from '#/libs/db/write-queue/index.server.js';

/** How long a SQLite write waits for another connection's lock (ms). */
const SQLITE_BUSY_TIMEOUT_MS = 5000;

/**
 * The client type the app codes against. Both dialects answer the same
 * query builder and relational query calls; the types are SQLite's.
 *
 * @typedef {import('drizzle-orm/libsql').LibSQLDatabase<{}, typeof relations>} Database
 */

/**
 * A transaction handle, as `db.transaction(async (tx) => …)` passes it.
 *
 * @typedef {Parameters<Parameters<Database['transaction']>[0]>[0]} Transaction
 */

/** @typedef {Database | Transaction} DatabaseOrTransaction */

/**
 * Create a Drizzle client.
 *
 * @param {{ url?: string, provider?: 'sqlite' | 'postgresql' }} [options]
 * @returns {Database}
 */
export function createDb({
  url = process.env.DATABASE_URL,
  provider = getDatabaseProvider(),
} = {}) {
  if (!url) throw new Error('DATABASE_URL is not set');

  if (provider === 'postgresql') {
    const pool = new pg.Pool({ connectionString: url });
    return /** @type {Database} */ (
      /** @type {unknown} */ (drizzlePostgres({ client: pool, relations }))
    );
  }

  const client = createClient({ url, timeout: SQLITE_BUSY_TIMEOUT_MS });
  return queueWrites(drizzleLibsql({ client, relations }));
}

/**
 * Close the client's connections (scripts and tests; the server keeps them).
 *
 * @param {Database} db
 */
export async function closeDb(db) {
  const client = /** @type {any} */ (db).$client;
  if (typeof client?.end === 'function') await client.end();
  else client?.close?.();
}
