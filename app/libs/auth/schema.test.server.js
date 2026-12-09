// Checks that prisma/schema.prisma has every table and column the admin and
// customer Better Auth instances (with their plugins) read and write, so an
// upgrade of better-auth that adds fields fails here instead of at runtime.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

import { getAuthTables } from 'better-auth/db';
import * as assert from 'remix/assert';
import { expect } from 'remix/assert';

import { adminAuth } from '#/libs/auth/admin/index.server.js';
import { customerAuth } from '#/libs/auth/customer/index.server.js';

/** Prisma scalar types each Better Auth field type may be stored as. */
const PRISMA_TYPES = {
  'string': ['String'],
  'number': ['Int', 'BigInt', 'Float', 'Decimal'],
  'boolean': ['Boolean'],
  'date': ['DateTime'],
  'json': ['Json', 'String'],
  'string[]': ['String[]', 'Json', 'String'],
  'number[]': ['Int[]', 'Json', 'String'],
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
 * Reads the scalar fields of each model in schema.prisma.
 *
 * @returns {Map<string, Map<string, { type: string, optional: boolean, hasDefault: boolean, unique: boolean }>>}
 */
function readPrismaModels() {
  const schema = readFileSync(resolve('prisma/schema.prisma'), 'utf8');
  const models = new Map();
  for (const [, name, body] of schema.matchAll(
    /^model (\w+) \{\n([^}]*)\}/gm
  )) {
    const fields = new Map();
    for (const line of body.split('\n')) {
      const match = line.trim().match(/^(\w+)\s+(\w+(?:\[\])?)(\?)?(.*)$/);
      if (!match) continue;
      const [, field, type, optional, attrs] = match;
      fields.set(field, {
        type,
        optional: Boolean(optional),
        hasDefault: /@default\(|@updatedAt/.test(attrs),
        unique: /@unique\b|@id\b/.test(attrs),
      });
    }
    models.set(name, fields);
  }
  return models;
}

/** The Prisma model name the Prisma adapter uses for a Better Auth model name. */
function prismaModelName(modelName) {
  return modelName.charAt(0).toUpperCase() + modelName.slice(1);
}

/**
 * The values of each enum in schema.prisma.
 *
 * @returns {Map<string, string[]>}
 */
function readPrismaEnums() {
  const schema = readFileSync(resolve('prisma/schema.prisma'), 'utf8');
  const enums = new Map();
  for (const [, name, body] of schema.matchAll(/^enum (\w+) \{\n([^}]*)\}/gm)) {
    enums.set(
      name,
      body
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^\w+$/.test(line))
    );
  }
  return enums;
}

const models = readPrismaModels();
const enums = readPrismaEnums();

/**
 * The Prisma enums whose values are exactly `values` (a Better Auth field
 * typed as a list of literals).
 *
 * @param {string[]} values
 */
function enumsWithValues(values) {
  const wanted = [...values].sort().join();
  return [...enums]
    .filter(([, members]) => [...members].sort().join() === wanted)
    .map(([name]) => name);
}

for (const [label, auth] of [
  ['admin', adminAuth],
  ['customer', customerAuth],
]) {
  describe(`${label} Better Auth schema`, () => {
    const tables = Object.values(getAuthTables(auth.options)).filter(
      // Rate limits live in memory unless storage is "database".
      (table) =>
        table.modelName !== 'rateLimit' ||
        auth.options.rateLimit?.storage === 'database'
    );

    for (const [modelName, table] of tables.map((table) => [
      prismaModelName(table.modelName),
      table,
    ])) {
      it(`prisma model ${modelName} has the fields Better Auth uses`, () => {
        const model = models.get(modelName);
        expect(model, `model ${modelName}`).toBeDefined();
        expect(model.has('id'), `${modelName}.id`).toBe(true);

        for (const [key, attr] of Object.entries(table.fields)) {
          const name = attr.fieldName ?? key;
          const label = `${modelName}.${name}`;
          const field = model.get(name);
          expect(field, label).toBeDefined();

          // A list of literals is a string column or a Prisma enum of them.
          const types = Array.isArray(attr.type)
            ? ['String', ...enumsWithValues(attr.type)]
            : PRISMA_TYPES[attr.type];
          expect(types, `${label} type`).toContain(field.type);

          // A field Better Auth may leave out needs a null or a default.
          if (attr.required === false && attr.defaultValue === undefined) {
            expect(
              field.optional || field.hasDefault,
              `${label} optional`
            ).toBe(true);
          }

          if (field.unique && !attr.unique && !EXTRA_UNIQUE.has(label)) {
            assert.fail(`${label} is @unique but Better Auth may repeat it`);
          }
        }
      });
    }
  });
}
