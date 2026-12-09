// app/core/inventory/tracking/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { filterTrackedInventoryItems } from '#/core/inventory/tracking/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertVariant } from '#/test/helpers/rows.js';

beforeEach(resetDatabase);

describe('filterTrackedInventoryItems', () => {
  it('returns only items of existing, tracked variants', async () => {
    const tracked = await insertVariant({ inventoryTracked: true });
    const untracked = await insertVariant({ inventoryTracked: false });

    const result = await filterTrackedInventoryItems(db, [
      { variantId: tracked.id, quantity: 2 },
      { variantId: untracked.id, quantity: 1 },
      { variantId: 'v-missing', quantity: 3 },
    ]);

    expect(result).toEqual([{ variantId: tracked.id, quantity: 2 }]);
  });

  it('returns an empty array when no items are provided', async () => {
    expect(await filterTrackedInventoryItems(db, [])).toEqual([]);
  });
});
