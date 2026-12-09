import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  DB_FOREIGN_KEY_VIOLATION,
  DB_RECORD_NOT_FOUND,
  DB_UNIQUE_VIOLATION,
  databaseErrorCode,
  isUniqueViolation,
  oneRow,
  publicError,
  recordNotFound,
} from '#/libs/db/errors/index.server.js';
import { ProductVariant, Setting } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';

beforeEach(resetDatabase);

/** @param {Promise<unknown>} promise */
async function errorOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('databaseErrorCode', () => {
  it('recognizes a unique violation', async () => {
    await db.insert(Setting).values({ key: 'k', value: '1' });
    const error = await errorOf(
      db.insert(Setting).values({ key: 'k', value: '2' })
    );
    expect(databaseErrorCode(error)).toBe(DB_UNIQUE_VIOLATION);
    expect(isUniqueViolation(error)).toBe(true);
  });

  it('recognizes a foreign key violation', async () => {
    const error = await errorOf(
      db.insert(ProductVariant).values({ productId: 'missing' })
    );
    expect(databaseErrorCode(error)).toBe(DB_FOREIGN_KEY_VIOLATION);
  });

  it('returns null for other errors', () => {
    expect(databaseErrorCode(new Error('boom'))).toBe(null);
    expect(databaseErrorCode(undefined)).toBe(null);
  });
});

describe('oneRow', () => {
  it('returns the first row or throws recordNotFound', () => {
    expect(oneRow([{ id: 'a' }])).toEqual({ id: 'a' });
    expect(() => oneRow([])).toThrow('Record not found');
    expect(databaseErrorCode(recordNotFound())).toBe(DB_RECORD_NOT_FOUND);
  });
});

describe('publicError', () => {
  it('hides the SQL of a unique violation behind its code', async () => {
    await db.insert(Setting).values({ key: 'secret-key', value: '1' });
    const error = await errorOf(
      db.insert(Setting).values({ key: 'secret-key', value: '2' })
    );
    expect(publicError(error)).toEqual({
      message: 'A record with that value already exists.',
      code: DB_UNIQUE_VIOLATION,
    });
  });

  it('gives the driver message for other failed queries', async () => {
    const error = await errorOf(
      db.insert(Setting).values(/** @type {any} */ ({ key: 'k' }))
    );
    const { message } = publicError(error);
    expect(message.startsWith('Failed query')).toBe(false);
    expect(message.includes('insert into')).toBe(false);
    expect(/null/i.test(message)).toBe(true);
  });

  it('passes other errors through', () => {
    expect(publicError(recordNotFound('Discount not found'))).toEqual({
      message: 'Discount not found',
      code: DB_RECORD_NOT_FOUND,
    });
    expect(publicError(new Error('boom'))).toEqual({
      message: 'boom',
      code: undefined,
    });
  });
});
