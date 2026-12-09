// app/libs/db/count/index.server.js
// Count the rows a relational-query `where` matches, without loading them:
// the `count` that went with Prisma's `findMany({ where })`.

import { SQL } from 'drizzle-orm';
import { relationsFilterToSQL } from 'drizzle-orm/relations';

import db from '#/libs/db/index.server.js';
import { relations } from '#/libs/db/schema/index.server.js';

/**
 * The SQL condition of a relational-query `where` for `table`, for the query
 * builder and `$count`. Relation filters (`{ variants: { sku } }`) included.
 *
 * @param {keyof typeof relations} table the query name, e.g. `'order'`
 * @param {object} [where]
 * @returns {SQL | undefined}
 */
export function whereSql(table, where) {
  if (!where || Object.keys(where).length === 0) return undefined;
  const config = relations[table];
  const built = relationsFilterToSQL(
    config.table,
    where,
    config.relations,
    relations,
    undefined
  );
  return built.sql ? new SQL(built.sql) : undefined;
}

/**
 * Count the rows of `table` that `db.query[table].findMany({ where })` would
 * return.
 *
 * @param {keyof typeof relations} table the query name, e.g. `'order'`
 * @param {object} [where]
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} [client]
 * @returns {Promise<number>}
 */
export function countWhere(table, where, client = db) {
  return client.$count(
    /** @type {any} */ (relations[table].table),
    whereSql(table, where)
  );
}
