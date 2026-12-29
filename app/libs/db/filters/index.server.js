// app/libs/db/filters/index.server.js
// Filters for Drizzle's relational queries (`db.query.<table>.findMany({
// where })`) that behave the same on SQLite and Postgres.

import { ilike, like, sql } from 'drizzle-orm';

import { isPostgres } from '#/libs/db/provider/index.server.js';

/** Operators whose value is an operand, not a nested filter. */
const VALUE_OPERATORS = new Set([
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'notIn',
  'like',
  'notLike',
  'ilike',
  'notIlike',
  'isNull',
  'isNotNull',
  'arrayContains',
  'arrayContained',
  'arrayOverlaps',
]);

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/**
 * Make a `where` filter of optional parts: fields and operators that are
 * `undefined` are left out, and `null` matches `IS NULL` (`{ isNull: true }`),
 * as Prisma's filters did. Drizzle refuses both as they are. `OR`/`AND`
 * entries that end up empty are dropped.
 *
 * @template {Record<string, any>} T
 * @param {T} where
 * @returns {T}
 */
export function whereOf(where) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (key === 'OR' || key === 'AND') {
      const parts = /** @type {unknown[]} */ (value)
        .filter((part) => part !== undefined)
        .map((part) => whereOf(/** @type {Record<string, any>} */ (part)));
      if (key === 'AND') {
        const kept = parts.filter((part) => Object.keys(part).length > 0);
        if (kept.length > 0) out[key] = kept;
      } else if (parts.length > 0) {
        // An empty part matches everything, so the OR does too.
        if (parts.some((part) => Object.keys(part).length === 0)) continue;
        out[key] = parts;
      }
      continue;
    }
    if (value === null) {
      out[key] = { isNull: true };
      continue;
    }
    if (key === 'RAW' || VALUE_OPERATORS.has(key) || !isPlainObject(value)) {
      out[key] = value;
      continue;
    }
    const nested = whereOf(value);
    if (Object.keys(nested).length > 0 || key === 'NOT') out[key] = nested;
    else if (Object.keys(value).length === 0) out[key] = value;
  }
  return /** @type {T} */ (out);
}

/**
 * Prisma's string filters, which these replace, put the value into the `LIKE`
 * pattern as it is: `%` and `_` in a search act as wildcards, and Postgres
 * reads `\` as its escape character. The helpers keep that, so searches find
 * what they found before.
 */

/**
 * A case-insensitive "contains" filter for a text column: `ILIKE` on
 * Postgres, `LIKE` on SQLite (case-insensitive for ASCII).
 *
 * @param {string} value
 */
export function containsFilter(value) {
  const pattern = `%${value}%`;
  return isPostgres() ? { ilike: pattern } : { like: pattern };
}

/**
 * An "equals" filter for a text column: case-insensitive on Postgres, exact on
 * SQLite (as with Prisma's `mode: 'insensitive'`, which SQLite lacked).
 *
 * @param {string} value
 */
export function equalsFilter(value) {
  return isPostgres() ? { ilike: value } : { eq: value };
}

/**
 * `containsFilter` as an SQL condition, for the query builder and `$count`.
 *
 * @param {import('drizzle-orm').Column} column
 * @param {string} value
 */
export function containsCondition(column, value) {
  const pattern = `%${value}%`;
  return isPostgres() ? ilike(column, pattern) : like(column, pattern);
}

/**
 * `column IN (values)` as an SQL condition that binds the whole list as one
 * JSON parameter. For lists that grow with the shop's data: `inArray` binds a
 * parameter per value, and a statement may have 32,766 on SQLite and 65,535 on
 * Postgres. An empty list matches nothing.
 *
 * @param {import('drizzle-orm').Column} column a text column
 * @param {string[]} values
 */
export function inListCondition(column, values) {
  const list = JSON.stringify(values);
  return isPostgres()
    ? sql`${column} in (select json_array_elements_text(${list}::json))`
    : sql`${column} in (select value from json_each(${list}))`;
}
