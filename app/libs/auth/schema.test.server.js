// Checks that prisma/schema.prisma has every table and column the admin and
// customer Better Auth instances (with their plugins) read and write, so an
// upgrade of better-auth that adds fields fails here instead of at runtime.

// Checks that the Drizzle tables the admin and customer Better Auth instances
// get (`adminAuthSchema`, `customerAuthSchema`) have every column they (with
// their plugins) read and write, so an upgrade of better-auth that adds
// fields fails here instead of at runtime.

import { describe, it } from 'node:test';

import { getAuthTables } from 'better-auth/db';
import { getColumns } from 'drizzle-orm';
import { getTableConfig as getPgTableConfig } from 'drizzle-orm/pg-core';
import { getTableConfig as getSqliteTableConfig } from 'drizzle-orm/sqlite-core';
import * as assert from 'remix/assert';
import { expect } from 'remix/assert';

import { adminAuth, adminAuthSchema } from '#/libs/auth/admin/index.server.js';
import {
  customerAuth,
  customerAuthSchema,
} from '#/libs/auth/customer/index.server.js';
import { isPostgres } from '#/libs/db/provider/index.server.js';

/** SQL types each Better Auth field type may be stored as (lowercase). */
const SQL_TYPES = {
  'string': ['text'],
  'number': ['integer', 'real', 'double precision'],
  'boolean': ['boolean'],
  'date': ['datetime', 'timestamp(3)'],
  'json': ['text'],
  'string[]': ['text'],
  'number[]': ['text'],
};

/**
 * Unique constraints the schema adds on purpose although Better Auth does not
 * ask for them. Better Auth must never write two rows with the same value.
 */
const EXTRA_UNIQUE = new Set([
  // One second factor per admin: enabling deletes the old row first.
  'TwoFactor.userId',
]);

/**
 * The columns of a table, with the single-column unique indexes marked.
 *
 * @param {any} table
 * @returns {{ name: string, columns: Map<string, { sqlType: string, enumValues?: string[], optional: boolean, hasDefault: boolean, unique: boolean }> }}
 */
function describeTable(table) {
  const config = isPostgres()
    ? getPgTableConfig(table)
    : getSqliteTableConfig(table);
  const unique = new Set(
    config.indexes
      .filter(
        (index) => index.config.unique && index.config.columns.length === 1
      )
      .map((index) => index.config.columns[0].name)
  );
  const columns = new Map();
  for (const column of Object.values(getColumns(table))) {
    columns.set(column.name, {
      sqlType: column.getSQLType().toLowerCase(),
      enumValues: column.enumValues,
      optional: !column.notNull,
      hasDefault: column.hasDefault,
      unique: column.primary || unique.has(column.name),
    });
  }
  return { name: config.name, columns };
}

for (const [label, auth, schema] of [
  ['admin', adminAuth, adminAuthSchema],
  ['customer', customerAuth, customerAuthSchema],
]) {
  describe(`${label} Better Auth schema`, () => {
    const tables = Object.values(getAuthTables(auth.options)).filter(
      // Rate limits live in memory unless storage is "database".
      (table) =>
        table.modelName !== 'rateLimit' ||
        auth.options.rateLimit?.storage === 'database'
    );

    for (const table of tables) {
      it(`table for ${table.modelName} has the columns Better Auth uses`, () => {
        const drizzleTable = schema[table.modelName];
        expect(drizzleTable, `table for ${table.modelName}`).toBeDefined();
        const { name: tableName, columns } = describeTable(drizzleTable);
        expect(columns.has('id'), `${tableName}.id`).toBe(true);

        for (const [key, attr] of Object.entries(table.fields)) {
          const name = attr.fieldName ?? key;
          const label = `${tableName}.${name}`;
          const column = columns.get(name);
          expect(column, label).toBeDefined();

          if (Array.isArray(attr.type)) {
            // A list of literals is a text column or an enum of exactly them.
            const values = [...(column.enumValues ?? [])].sort().join();
            expect(
              column.sqlType === 'text' ||
                values === [...attr.type].sort().join(),
              `${label} type`
            ).toBe(true);
          } else {
            expect(SQL_TYPES[attr.type], `${label} type`).toContain(
              column.sqlType
            );
          }

          // A field Better Auth may leave out needs a null or a default.
          if (attr.required === false && attr.defaultValue === undefined) {
            expect(
              column.optional || column.hasDefault,
              `${label} optional`
            ).toBe(true);
          }

          if (
            column.unique &&
            name !== 'id' &&
            !attr.unique &&
            !EXTRA_UNIQUE.has(label)
          ) {
            assert.fail(`${label} is unique but Better Auth may repeat it`);
          }
        }
      });
    }
  });
}
