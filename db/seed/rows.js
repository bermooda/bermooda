// db/seed/rows.js
// Row helpers for the demo seed. They take the `{ where, create, update }`
// and `{ data }` arguments the seed passes, with `where` holding column
// values (compound keys such as `{ a_b: { a, b } }` are spread) and
// `{ in: [...] }` for lists. Every seed write is idempotent, so the seed
// can run again over its own data.

import { and, asc, desc, eq, inArray } from 'drizzle-orm';

/**
 * @typedef {import('#/libs/db/client.server.js').Database} Database
 * @typedef {any} Table a table from `#/libs/db/schema/index.server.js`
 */

/**
 * The SQL condition for a `where` of column values.
 *
 * @param {Table} table
 * @param {Record<string, any>} where
 */
function condition(table, where) {
  const parts = [];
  for (const [key, value] of Object.entries(where)) {
    if (!(key in table)) {
      // A compound unique key: `{ productId_categoryId: { ... } }`.
      parts.push(condition(table, value));
    } else if (value && typeof value === 'object' && 'in' in value) {
      parts.push(inArray(table[key], value.in));
    } else {
      parts.push(eq(table[key], value));
    }
  }
  return and(...parts);
}

/**
 * Insert `create`, or update the matching row with `update`.
 *
 * @param {Database} db
 * @param {Table} table
 * @param {{ where: Record<string, any>, create: Record<string, any>, update?: Record<string, any> }} args
 */
export async function upsert(db, table, { where, create, update = {} }) {
  const existing = await findOne(db, table, { where });
  if (!existing) {
    const [row] = await db.insert(table).values(create).returning();
    return row;
  }
  if (Object.keys(update).length === 0) return existing;
  const [row] = await db
    .update(table)
    .set(update)
    .where(condition(table, where))
    .returning();
  return row;
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ where: Record<string, any> }} args
 */
export async function findOne(db, table, { where }) {
  const [row] = await db
    .select()
    .from(table)
    .where(condition(table, where))
    .limit(1);
  return row ?? null;
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ where: Record<string, any> }} args
 */
export async function findOneOrThrow(db, table, args) {
  const row = await findOne(db, table, args);
  if (!row) {
    throw new Error(`Seed row not found: ${JSON.stringify(args.where)}`);
  }
  return row;
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ where?: Record<string, any>, orderBy?: Record<string, 'asc' | 'desc'> }} [args]
 */
export async function findMany(db, table, { where, orderBy } = {}) {
  let query = db.select().from(table).$dynamic();
  if (where) query = query.where(condition(table, where));
  if (orderBy) {
    const [[column, direction]] = Object.entries(orderBy);
    query = query.orderBy(
      direction === 'desc' ? desc(table[column]) : asc(table[column])
    );
  }
  return query;
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ data: Record<string, any> | Array<Record<string, any>> }} args
 */
export async function create(db, table, { data }) {
  const rows = await db.insert(table).values(data).returning();
  return Array.isArray(data) ? rows : rows[0];
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ where: Record<string, any>, data: Record<string, any> }} args
 */
export async function update(db, table, { where, data }) {
  const [row] = await db
    .update(table)
    .set(data)
    .where(condition(table, where))
    .returning();
  return row;
}

/**
 * @param {Database} db
 * @param {Table} table
 * @param {{ where: Record<string, any> }} args
 */
export async function deleteMany(db, table, { where }) {
  await db.delete(table).where(condition(table, where));
}
