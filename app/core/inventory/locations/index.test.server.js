// app/core/inventory/locations/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { InventoryLevel, Location } from '#/libs/db/schema/index.server.js';
import {
  createLocation,
  ensureDefaultLocation,
  getTotalAvailableQuantity,
  listInventoryLevelsForVariants,
  listLocations,
  listLocationsWithInventory,
  listVariantInventoryLevels,
  setDefaultLocationQuantity,
  setInventoryLevelQuantity,
} from '#/core/inventory/locations/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertRow, insertVariant } from '#/test/helpers/rows.js';

beforeEach(resetDatabase);

/** @param {string} variantId */
async function inventoryCount(variantId) {
  const variant = await db.query.productVariant.findFirst({
    where: { id: variantId },
  });
  return variant?.inventoryCount;
}

describe('ensureDefaultLocation', () => {
  it('creates the default location once', async () => {
    const first = await ensureDefaultLocation();
    const second = await ensureDefaultLocation();
    expect(first).toMatchObject({ code: 'default', isDefault: true });
    expect(second.id).toBe(first.id);
    expect((await db.query.location.findMany()).length).toBe(1);
  });
});

describe('createLocation', () => {
  it('creates an active location with pickup flag', async () => {
    const location = await createLocation({
      name: 'Main warehouse',
      code: 'main',
      allowsPickup: true,
    });
    expect(location).toMatchObject({
      name: 'Main warehouse',
      code: 'main',
      active: true,
      allowsPickup: true,
      isDefault: false,
    });
  });
});

describe('listing', () => {
  it('lists locations default first with their level counts', async () => {
    const variant = await insertVariant();
    const north = await insertRow(Location, { name: 'North', code: 'n' });
    await insertRow(Location, { name: 'Annex', code: 'a' });
    const main = await insertRow(Location, {
      name: 'Main',
      code: 'm',
      isDefault: true,
    });
    await insertRow(InventoryLevel, {
      variantId: variant.id,
      locationId: north.id,
      quantity: 3,
    });

    const locations = await listLocations();

    expect(locations.map((l) => [l.name, l._count.inventoryLevels])).toEqual([
      ['Main', 0],
      ['Annex', 0],
      ['North', 1],
    ]);
    expect(locations[0].id).toBe(main.id);
  });

  it('loads locations with nested inventory levels and variants', async () => {
    const variant = await insertVariant({ sku: 'HAT' });
    const location = await insertRow(Location, { name: 'Main', code: 'm' });
    await insertRow(InventoryLevel, {
      variantId: variant.id,
      locationId: location.id,
      quantity: 4,
    });

    const [loaded] = await listLocationsWithInventory();

    expect(loaded.inventoryLevels.length).toBe(1);
    expect(loaded.inventoryLevels[0].variant).toEqual({
      id: variant.id,
      sku: 'HAT',
      productId: variant.productId,
    });
  });
});

describe('listInventoryLevelsForVariants', () => {
  it('returns an empty object when no variant ids are provided', async () => {
    await expect(listInventoryLevelsForVariants([])).resolves.toEqual({});
  });

  it('backfills missing levels from inventoryCount and groups by variant', async () => {
    const a = await insertVariant({ inventoryCount: 7 });
    const b = await insertVariant({ inventoryCount: 0 });
    const annex = await insertRow(Location, { name: 'Annex', code: 'a' });
    await insertRow(InventoryLevel, {
      variantId: a.id,
      locationId: annex.id,
      quantity: 2,
    });

    const result = await listInventoryLevelsForVariants([a.id, b.id]);

    expect(
      result[a.id].map((level) => [level.location.code, level.quantity])
    ).toEqual([
      ['default', 7],
      ['a', 2],
    ]);
    expect(result[b.id].map((level) => level.quantity)).toEqual([0]);
  });
});

describe('quantities', () => {
  it('sets a level and syncs the variant inventoryCount', async () => {
    const variant = await insertVariant();
    const annex = await insertRow(Location, { name: 'Annex', code: 'a' });

    await setDefaultLocationQuantity(variant.id, 5);
    const level = await setInventoryLevelQuantity(variant.id, annex.id, 3);
    expect(level.quantity).toBe(3);
    await setInventoryLevelQuantity(variant.id, annex.id, 4);

    expect(await inventoryCount(variant.id)).toBe(9);
    expect(await getTotalAvailableQuantity(variant.id)).toBe(9);
    const levels = await listVariantInventoryLevels(variant.id);
    expect(levels.map((l) => [l.location.code, l.quantity])).toEqual([
      ['default', 5],
      ['a', 4],
    ]);
  });

  it('counts only active locations, else inventoryCount', async () => {
    const variant = await insertVariant({ inventoryCount: 6 });
    expect(await getTotalAvailableQuantity(variant.id)).toBe(6);

    const closed = await insertRow(Location, {
      name: 'Closed',
      code: 'c',
      active: false,
    });
    const open = await insertRow(Location, { name: 'Open', code: 'o' });
    await insertRow(InventoryLevel, {
      variantId: variant.id,
      locationId: closed.id,
      quantity: 10,
    });
    await insertRow(InventoryLevel, {
      variantId: variant.id,
      locationId: open.id,
      quantity: 2,
    });
    expect(await getTotalAvailableQuantity(variant.id)).toBe(2);
    expect(await getTotalAvailableQuantity('missing')).toBe(0);
  });
});
