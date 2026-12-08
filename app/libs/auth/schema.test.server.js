// Checks that prisma/schema.prisma has every table and column the admin and
// customer Better Auth instances (with their plugins) read and write, so an
// upgrade of better-auth that adds fields fails here instead of at runtime.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { getAuthTables } from 'better-auth/db';
import { describe, expect, it } from 'vitest';

import { adminAuth } from '#/libs/auth/admin/index.server';
import { customerAuth } from '#/libs/auth/customer/index.server';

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
  // Known gap: two providers may return the same account id. Fix separately.
  'Account.accountId',
  'CustomerAccount.accountId',
]);

/** Known gaps: fields Better Auth may write that the schema lacks. */
const MISSING_FIELDS = new Set([
  // Better Auth writes the profile image on social sign-up. Fix separately.
  'Customer.image',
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

const models = readPrismaModels();

describe.each([
  ['admin', adminAuth],
  ['customer', customerAuth],
])('%s Better Auth schema', (_label, auth) => {
  const tables = Object.values(getAuthTables(auth.options)).filter(
    // Rate limits live in memory unless storage is "database".
    (table) =>
      table.modelName !== 'rateLimit' ||
      auth.options.rateLimit?.storage === 'database'
  );

  it.each(tables.map((table) => [prismaModelName(table.modelName), table]))(
    'prisma model %s has the fields Better Auth uses',
    (modelName, table) => {
      const model = models.get(modelName);
      expect(model, `model ${modelName}`).toBeDefined();
      expect(model.has('id'), `${modelName}.id`).toBe(true);

      for (const [key, attr] of Object.entries(table.fields)) {
        const name = attr.fieldName ?? key;
        const label = `${modelName}.${name}`;
        const field = model.get(name);
        if (!field && MISSING_FIELDS.has(label)) continue;
        expect(field, label).toBeDefined();

        const types = Array.isArray(attr.type)
          ? ['String']
          : PRISMA_TYPES[attr.type];
        expect(types, `${label} type`).toContain(field.type);

        // A field Better Auth may leave out needs a null or a default.
        if (attr.required === false && attr.defaultValue === undefined) {
          expect(field.optional || field.hasDefault, `${label} optional`).toBe(
            true
          );
        }

        if (field.unique && !attr.unique && !EXTRA_UNIQUE.has(label)) {
          expect.fail(`${label} is @unique but Better Auth may repeat it`);
        }
      }
    }
  );
});
