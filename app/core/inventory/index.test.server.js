// app/core/inventory/index.test.server.js
// Stock movements across locations, against the test database.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { InventoryLevel, Location } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow, insertVariant } from '#/test/helpers/rows.js';

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

const { queueEmit } = await import('#/core/events/job.server.js');
const { decrementInventory, incrementInventory } =
  await import('#/core/inventory/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

/** @param {string} variantId */
async function levelsOf(variantId) {
  const levels = await db.query.inventoryLevel.findMany({
    where: { variantId },
    with: { location: true },
  });
  return Object.fromEntries(
    levels.map((level) => [level.location.code, level.quantity])
  );
}

/** @param {string} variantId */
async function inventoryCount(variantId) {
  const variant = await db.query.productVariant.findFirst({
    where: { id: variantId },
  });
  return variant?.inventoryCount;
}

describe('decrementInventory', () => {
  it('skips untracked variants', async () => {
    const variant = await insertVariant({
      inventoryTracked: false,
      inventoryCount: 1,
    });

    await decrementInventory([{ variantId: variant.id, quantity: 5 }]);

    expect(await inventoryCount(variant.id)).toBe(1);
    expect(await db.query.inventoryLevel.findMany()).toEqual([]);
  });

  it('throws INSUFFICIENT_INVENTORY with details and changes nothing', async () => {
    const low = await insertVariant({ inventoryCount: 2 });
    const ok = await insertVariant({ inventoryCount: 9 });

    let caught;
    try {
      await decrementInventory([
        { variantId: ok.id, quantity: 1 },
        { variantId: low.id, quantity: 5 },
      ]);
    } catch (err) {
      caught = err;
    }

    expect(caught?.message).toBe('INSUFFICIENT_INVENTORY');
    expect(caught?.details).toEqual([
      { variantId: low.id, requested: 5, available: 2 },
    ]);
    expect(await inventoryCount(ok.id)).toBe(9);
  });

  it('takes stock from the default location first, then the fullest', async () => {
    const variant = await insertVariant({ inventoryCount: 4 });
    const annex = await insertRow(Location, { name: 'Annex', code: 'a' });
    const depot = await insertRow(Location, { name: 'Depot', code: 'd' });
    // The default location (created on demand) holds the legacy count.
    await decrementInventory([{ variantId: variant.id, quantity: 1 }]);
    for (const [location, quantity] of [
      [annex, 2],
      [depot, 6],
    ]) {
      await insertRow(InventoryLevel, {
        variantId: variant.id,
        locationId: location.id,
        quantity,
      });
    }

    await decrementInventory([{ variantId: variant.id, quantity: 7 }]);

    expect(await levelsOf(variant.id)).toEqual({ default: 0, d: 2, a: 2 });
    expect(await inventoryCount(variant.id)).toBe(4);
  });

  it('runs inside a given transaction', async () => {
    const variant = await insertVariant({ inventoryCount: 3 });

    await expect(
      db.transaction(async (tx) => {
        await decrementInventory([{ variantId: variant.id, quantity: 2 }], tx);
        expect(
          (
            await tx.query.productVariant.findFirst({
              where: { id: variant.id },
            })
          )?.inventoryCount
        ).toBe(1);
        throw new Error('roll back');
      })
    ).rejects.toThrow('roll back');

    expect(await inventoryCount(variant.id)).toBe(3);
  });
});

describe('incrementInventory', () => {
  it('restocks the default location and emits inventory.restocked', async () => {
    const variant = await insertVariant({ inventoryCount: 0 });

    await incrementInventory([{ variantId: variant.id, quantity: 4 }]);

    expect(await levelsOf(variant.id)).toEqual({ default: 4 });
    expect(await inventoryCount(variant.id)).toBe(4);
    expect(queueEmit).toHaveBeenCalledWith('inventory.restocked', {
      variantId: variant.id,
    });
  });

  it('does not emit when the variant was already in stock', async () => {
    const variant = await insertVariant({ inventoryCount: 2 });

    await incrementInventory([{ variantId: variant.id, quantity: 1 }]);

    expect(await inventoryCount(variant.id)).toBe(3);
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('skips untracked variants', async () => {
    const variant = await insertVariant({ inventoryTracked: false });

    await incrementInventory([{ variantId: variant.id, quantity: 10 }]);

    expect(await db.query.inventoryLevel.findMany()).toEqual([]);
    expect(await db.query.location.findMany()).toEqual([]);
  });
});
