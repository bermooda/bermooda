import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { countWhere } from '#/libs/db/count/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  insertOrder,
  insertProduct,
  insertVariant,
} from '#/test/helpers/rows.js';

describe('countWhere', () => {
  beforeEach(resetDatabase);

  it('counts the rows findMany returns for the same where', async () => {
    await insertOrder({ status: 'paid', email: 'a@example.com' });
    await insertOrder({ status: 'paid', email: 'b@example.com' });
    await insertOrder({ status: 'pending', email: 'a@example.com' });

    const where = {
      status: 'paid',
      OR: [{ email: { like: 'a@%' } }, { orderNumber: 'none' }],
    };

    expect(await countWhere('order', where)).toBe(
      (await db.query.order.findMany({ where })).length
    );
    expect(await countWhere('order', where)).toBe(1);
  });

  it('counts every row without a where', async () => {
    await insertOrder();
    await insertOrder();

    expect(await countWhere('order')).toBe(2);
    expect(await countWhere('order', {})).toBe(2);
  });

  it('supports relation filters', async () => {
    await insertVariant({ sku: 'S1' });
    await insertVariant({ sku: 'S2' });
    await insertProduct();

    expect(await countWhere('product', { variants: { sku: 'S1' } })).toBe(1);
    expect(await countWhere('product', { NOT: { variants: true } })).toBe(1);
  });
});
