// app/libs/db/lock/index.server.js
// Row locks for read-check-write steps, on SQLite and Postgres.

import { inArray } from 'drizzle-orm';

import { isPostgres } from '#/libs/db/provider/index.server.js';

/**
 * Lock rows until the transaction ends, so that what it reads next stays true
 * while it writes: a second transaction that locks the same rows waits here,
 * and then reads what the first one wrote.
 *
 * Rows are locked in id order, so transactions that lock the same rows cannot
 * deadlock. One that locks several tables takes them in the order checkout
 * does: product variants, discounts, customer, gift card.
 *
 * SQLite needs no row locks: its transactions start as writers
 * (`BEGIN IMMEDIATE`) and run one at a time.
 *
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 * @param {any} table a table with an `id` column
 * @param {string[]} ids
 */
export async function lockRows(tx, table, ids) {
  if (!isPostgres() || ids.length === 0) return;
  // `NO KEY UPDATE`: does not wait for the key-share locks that inserting a
  // row with a foreign key to these rows takes.
  await /** @type {any} */ (tx)
    .select({ id: table.id })
    .from(table)
    .where(inArray(table.id, [...new Set(ids)]))
    .orderBy(table.id)
    .for('no key update');
}
