import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Product } from '#/libs/db/schema/index.server.js';
import { updateById } from '#/libs/db/update/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertProduct } from '#/test/helpers/rows.js';

describe('updateById', () => {
  beforeEach(resetDatabase);

  it('updates the given values, skipping undefined ones', async () => {
    const product = await insertProduct({ productType: 'physical' });
    const publishedAt = new Date('2026-01-01T00:00:00.000Z');

    const updated = await updateById(Product, product.id, {
      publishedAt,
      productType: undefined,
    });

    expect(updated).toMatchObject({ publishedAt, productType: 'physical' });
  });

  it('returns the row unchanged when there is nothing to update', async () => {
    const product = await insertProduct();

    expect(await updateById(Product, product.id, {})).toEqual(product);
  });

  it('fails with DB_RECORD_NOT_FOUND for a missing row', async () => {
    for (const values of [{ publishedAt: null }, {}]) {
      await expect(
        updateById(Product, 'missing', values, { message: 'No product' })
      ).rejects.toMatchObject({
        code: 'DB_RECORD_NOT_FOUND',
        message: 'No product',
      });
    }
  });

  it('writes through a transaction', async () => {
    const product = await insertProduct();

    await db.transaction(async (tx) => {
      await updateById(
        Product,
        product.id,
        { publishedAt: new Date() },
        { client: tx }
      );
    });

    const stored = await db.query.product.findFirst({
      where: { id: product.id },
    });
    expect(stored?.publishedAt).toBeInstanceOf(Date);
  });
});
