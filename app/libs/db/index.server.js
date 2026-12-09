// app/libs/db/index.server.js
// The app's database client (Drizzle). Tables come from
// `#/libs/db/schema/index.server.js`:
//
//   import db from '#/libs/db/index.server.js';
//   import { Product } from '#/libs/db/schema/index.server.js';
//
//   await db.query.product.findMany({ where: { publishedAt: { isNotNull: true } } });
//   await db.update(Product).set({ position: 1 }).where(eq(Product.id, id));

import { createDb } from '#/libs/db/client.server.js';

/** @typedef {import('#/libs/db/client.server.js').Database} Database */
/** @typedef {import('#/libs/db/client.server.js').Transaction} Transaction */
/** @typedef {import('#/libs/db/client.server.js').DatabaseOrTransaction} DatabaseOrTransaction */

/** @type {Database} */
const db = /** @type {any} */ (globalThis).bermoodaDb || createDb();

// Development restarts re-import modules: keep one client per process.
if (process.env.NODE_ENV !== 'production') {
  /** @type {any} */ (globalThis).bermoodaDb ??= db;
}

export { db };
export default db;
