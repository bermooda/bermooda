// app/libs/db/update/index.server.js
// Update one row by id the way Prisma's `update({ where: { id }, data })` did:
// `undefined` values are left out, an update with nothing to change returns
// the row as it is, and a missing row fails with `DB_RECORD_NOT_FOUND`.

import { eq } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';

/**
 * @template {import('drizzle-orm').Table & { id: import('drizzle-orm').Column }} T
 * @param {T} table
 * @param {string} id
 * @param {Partial<T['$inferInsert']>} values
 * @param {{
 *   client?: import('#/libs/db/client.server.js').DatabaseOrTransaction,
 *   message?: string,
 * }} [options]
 * @returns {Promise<T['$inferSelect']>}
 */
export async function updateById(
  table,
  id,
  values,
  { client = db, message = 'Record not found' } = {}
) {
  const changes = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  );
  const anyTable = /** @type {any} */ (table);

  if (Object.keys(changes).length === 0) {
    return oneRow(
      await client.select().from(anyTable).where(eq(anyTable.id, id)).limit(1),
      message
    );
  }

  return oneRow(
    await client
      .update(anyTable)
      .set(changes)
      .where(eq(anyTable.id, id))
      .returning(),
    message
  );
}
