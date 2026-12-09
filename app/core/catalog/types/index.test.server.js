// app/core/catalog/types/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { BundleItem } from '#/libs/db/schema/index.server.js';
import { expandBundleInventoryItems } from '#/core/catalog/types/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import {
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

beforeEach(resetDatabase);

describe('expandBundleInventoryItems', () => {
  it('passes through non-bundle items and skips unknown variants', async () => {
    const variant = await insertVariant();

    const items = await expandBundleInventoryItems([
      { variantId: variant.id, quantity: 2 },
      { variantId: 'missing', quantity: 1 },
    ]);

    expect(items).toEqual([{ variantId: variant.id, quantity: 2 }]);
  });

  it('expands a bundle into its component variants, in order', async () => {
    const bundle = await insertProduct({ productType: 'bundle' });
    const bundleVariant = await insertVariant({ productId: bundle.id });
    const a = await insertVariant();
    const b = await insertVariant();
    await insertRow(BundleItem, {
      bundleProductId: bundle.id,
      componentVariantId: a.id,
      quantity: 2,
      createdAt: new Date('2026-01-01'),
    });
    await insertRow(BundleItem, {
      bundleProductId: bundle.id,
      componentVariantId: b.id,
      quantity: 1,
      createdAt: new Date('2026-01-02'),
    });

    const items = await expandBundleInventoryItems([
      { variantId: bundleVariant.id, quantity: 3 },
    ]);

    expect(items).toEqual([
      { variantId: a.id, quantity: 6 },
      { variantId: b.id, quantity: 3 },
    ]);
  });
});
