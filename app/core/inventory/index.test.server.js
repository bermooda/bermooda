// app/core/inventory/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    $transaction: fn(),
  },
});

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

await mockModule('#/core/inventory/locations/index.server.js', {
  getTotalAvailableQuantity: fn(),
  decrementLocationLevels: fn(),
  incrementLocationLevels: fn(),
});

await mockModule('#/core/inventory/tracking/index.server.js', {
  filterTrackedInventoryItems: fn(),
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { decrementInventory, incrementInventory } =
  await import('#/core/inventory/index.server.js');
const {
  decrementLocationLevels,
  getTotalAvailableQuantity,
  incrementLocationLevels,
} = await import('#/core/inventory/locations/index.server.js');
const { filterTrackedInventoryItems } =
  await import('#/core/inventory/tracking/index.server.js');

const txClient = {};

beforeEach(() => {
  clearAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(txClient));
});

describe('decrementInventory', () => {
  it('skips when no tracked variants are returned', async () => {
    filterTrackedInventoryItems.mockResolvedValue([]);

    await decrementInventory(
      [{ variantId: 'v-untracked', quantity: 5 }],
      txClient
    );

    expect(decrementLocationLevels).not.toHaveBeenCalled();
  });

  it('throws INSUFFICIENT_INVENTORY with details when stock is insufficient', async () => {
    filterTrackedInventoryItems.mockResolvedValue([
      { variantId: 'v-low', quantity: 5 },
    ]);
    getTotalAvailableQuantity.mockResolvedValue(2);

    let caughtErr;
    try {
      await decrementInventory([{ variantId: 'v-low', quantity: 5 }], txClient);
    } catch (err) {
      caughtErr = err;
    }

    expect(caughtErr.message).toBe('INSUFFICIENT_INVENTORY');
    expect(caughtErr.details).toEqual([
      { variantId: 'v-low', requested: 5, available: 2 },
    ]);
  });

  it('decrements tracked variants when stock is sufficient', async () => {
    filterTrackedInventoryItems.mockResolvedValue([
      { variantId: 'v-ok', quantity: 3 },
    ]);
    getTotalAvailableQuantity.mockResolvedValue(10);

    await decrementInventory([{ variantId: 'v-ok', quantity: 3 }], txClient);

    expect(decrementLocationLevels).toHaveBeenCalledWith(txClient, 'v-ok', 3);
  });
});

describe('incrementInventory', () => {
  it('increments tracked variants and emits restock event', async () => {
    filterTrackedInventoryItems.mockResolvedValue([
      { variantId: 'v-tracked', quantity: 4 },
    ]);
    incrementLocationLevels.mockResolvedValue({
      previousTotal: 0,
      newTotal: 4,
    });

    await incrementInventory(
      [{ variantId: 'v-tracked', quantity: 4 }],
      txClient
    );

    expect(incrementLocationLevels).toHaveBeenCalledWith(
      txClient,
      'v-tracked',
      4
    );
    expect(queueEmit).toHaveBeenCalledWith('inventory.restocked', {
      variantId: 'v-tracked',
    });
  });

  it('skips untracked variants during increment', async () => {
    filterTrackedInventoryItems.mockResolvedValue([]);

    await incrementInventory(
      [{ variantId: 'v-untracked', quantity: 10 }],
      txClient
    );

    expect(incrementLocationLevels).not.toHaveBeenCalled();
  });
});
