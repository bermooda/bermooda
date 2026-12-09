// app/core/inventory/tracking.test.server.js

import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    productVariant: {
      findMany: fn(),
    },
  },
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { filterTrackedInventoryItems } =
  await import('#/core/inventory/tracking/index.server.js');

describe('filterTrackedInventoryItems', () => {
  it('returns only tracked variants', async () => {
    prisma.productVariant.findMany.mockResolvedValue([
      { id: 'v-tracked', inventoryTracked: true },
      { id: 'v-untracked', inventoryTracked: false },
    ]);

    const result = await filterTrackedInventoryItems(prisma, [
      { variantId: 'v-tracked', quantity: 2 },
      { variantId: 'v-untracked', quantity: 1 },
      { variantId: 'v-missing', quantity: 3 },
    ]);

    expect(result).toEqual([{ variantId: 'v-tracked', quantity: 2 }]);
  });

  it('returns an empty array when no items are provided', async () => {
    const result = await filterTrackedInventoryItems(prisma, []);
    expect(result).toEqual([]);
    expect(prisma.productVariant.findMany).not.toHaveBeenCalled();
  });
});
