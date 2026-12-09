// app/libs/db/schema/kit.server.js
// What `defineTables(k)` (`./tables.server.js`) needs from a dialect: the
// table and constraint builders, and one column builder per column kind.
// `./sqlite.server.js` and `./postgres.server.js` implement it.

import { createId } from '@paralleldrive/cuid2';

/**
 * @typedef {object} DialectKit
 * @property {any} table - `sqliteTable` / `pgTable`
 * @property {any} index
 * @property {any} uniqueIndex
 * @property {any} foreignKey
 * @property {() => any} id - text primary key, a cuid unless one is given
 * @property {() => any} text
 * @property {() => any} integer
 * @property {() => any} float - `REAL` / `DOUBLE PRECISION`
 * @property {() => any} boolean
 * @property {() => any} datetime - a `Date` (milliseconds, UTC)
 * @property {() => any} role - the `Role` enum: `admin` | `staff`
 */

/** The values of the `Role` enum. */
export const ROLES = /** @type {const} */ (['admin', 'staff']);

/** A new primary key (cuid2), as `@default(cuid())` gave before. */
export const newId = () => createId();
