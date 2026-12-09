// app/core/catalog/types.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    productVariant: { findUnique: fn() },
    bundleItem: { findMany: fn() },
  },
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { expandBundleInventoryItems } =
  await import('#/core/catalog/types/index.server.js');

beforeEach(() => {
  clearAllMocks();
});

describe('expandBundleInventoryItems', () => {
  it('passes through non-bundle items', async () => {
    prisma.productVariant.findUnique.mockResolvedValue({
      id: 'v1',
      productId: 'p1',
      product: { productType: 'physical' },
    });

    const items = await expandBundleInventoryItems([
      { variantId: 'v1', quantity: 2 },
    ]);

    expect(items).toEqual([{ variantId: 'v1', quantity: 2 }]);
  });

  it('expands bundle into component variants', async () => {
    prisma.productVariant.findUnique.mockResolvedValue({
      id: 'bundle-v',
      productId: 'bundle-p',
      product: { productType: 'bundle' },
    });
    prisma.bundleItem.findMany.mockResolvedValue([
      { componentVariantId: 'comp-a', quantity: 2 },
      { componentVariantId: 'comp-b', quantity: 1 },
    ]);

    const items = await expandBundleInventoryItems([
      { variantId: 'bundle-v', quantity: 3 },
    ]);

    expect(items).toEqual([
      { variantId: 'comp-a', quantity: 6 },
      { variantId: 'comp-b', quantity: 3 },
    ]);
  });
});
