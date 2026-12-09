// app/libs/db/schema/sqlite.server.js
// The SQLite column types for `defineTables` (`./tables.server.js`).
//
// Columns keep the types Prisma declared: `BOOLEAN` holds 0/1 and `DATETIME`
// holds ISO 8601 text (`2026-01-02T03:04:05.678+00:00`), the format Prisma's
// SQLite adapter wrote. Rows written by older Prisma versions as epoch
// milliseconds, and `CURRENT_TIMESTAMP` defaults, read back too.

import {
  customType,
  foreignKey,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import { newId, ROLES } from '#/libs/db/schema/kit.server.js';

/**
 * @param {string | number} value
 * @returns {Date}
 */
export function parseSqliteDate(value) {
  if (typeof value === 'number') return new Date(value);
  if (/^\d+$/.test(value)) return new Date(Number(value));
  // `CURRENT_TIMESTAMP` is `YYYY-MM-DD HH:MM:SS`, in UTC.
  if (!value.includes('T')) return new Date(`${value.replace(' ', 'T')}Z`);
  return new Date(value);
}

const datetime = customType({
  dataType: () => 'DATETIME',
  // Like Prisma, takes an ISO string or epoch milliseconds as well as a Date
  // (request bodies pass dates as strings), and stores the normalized form.
  /** @param {Date | string | number} value */
  toDriver: (value) =>
    (value instanceof Date ? value : new Date(value))
      .toISOString()
      .replace('Z', '+00:00'),
  fromDriver: (value) =>
    parseSqliteDate(/** @type {string | number} */ (value)),
  fromJson: (value) => parseSqliteDate(/** @type {string | number} */ (value)),
});

const boolean = customType({
  dataType: () => 'BOOLEAN',
  /** @param {boolean} value */
  toDriver: (value) => (value ? 1 : 0),
  fromDriver: (value) => Boolean(value),
  fromJson: (value) => Boolean(value),
});

/** @type {import('#/libs/db/schema/kit.server.js').DialectKit} */
export const sqliteKit = {
  table: sqliteTable,
  index,
  uniqueIndex,
  foreignKey,
  id: () => text().primaryKey().notNull().$defaultFn(newId),
  text: () => text(),
  integer: () => integer(),
  float: () => real(),
  boolean: () => boolean(),
  datetime: () => datetime(),
  role: () => text({ enum: ROLES }),
};
