// app/core/inventory/index.server.js
// Inventory service: atomic decrement/increment and availability.

import db from '#/libs/db/index.server.js';
import { lockRows } from '#/libs/db/lock/index.server.js';
import { ProductVariant } from '#/libs/db/schema/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import {
  decrementLocationLevels,
  getTotalAvailableQuantity,
  incrementLocationLevels,
} from '#/core/inventory/locations/index.server.js';
import { filterTrackedInventoryItems } from '#/core/inventory/tracking/index.server.js';

/**
 * Stock changes of a variant run one after the other: they lock its row.
 *
 * @param {import('#/libs/db/index.server.js').Transaction} tx
 * @param {Array<{ variantId: string }>} items
 */
function lockVariants(tx, items) {
  return lockRows(
    tx,
    ProductVariant,
    items.map((item) => item.variantId)
  );
}

// ---------------------------------------------------------------------------
// decrementInventory
// ---------------------------------------------------------------------------

/**
 * Decrement inventory for one or more variants atomically in a transaction.
 * @param {Array<{variantId: string, quantity: number}>} items
 * @param {import('#/libs/db/index.server.js').Transaction} [tx] - run inside this transaction
 * @throws {Error} 'INSUFFICIENT_INVENTORY' with `.details` array if any item lacks stock
 */
export async function decrementInventory(items, tx) {
  const run = async (client) => {
    const trackedItems = await filterTrackedInventoryItems(client, items);
    if (trackedItems.length === 0) return;
    await lockVariants(client, trackedItems);

    const insufficient = [];

    for (const { variantId, quantity } of trackedItems) {
      const available = await getTotalAvailableQuantity(variantId, client);
      if (available < quantity) {
        insufficient.push({ variantId, requested: quantity, available });
      }
    }

    if (insufficient.length > 0) {
      const err = new Error('INSUFFICIENT_INVENTORY');
      err.details = insufficient;
      throw err;
    }

    for (const { variantId, quantity } of trackedItems) {
      await decrementLocationLevels(client, variantId, quantity);
    }
  };

  if (tx) {
    return run(tx);
  }

  return db.transaction(run);
}

// ---------------------------------------------------------------------------
// incrementInventory
// ---------------------------------------------------------------------------

/**
 * Increment inventory for one or more variants (for refunds/cancellations).
 * @param {Array<{variantId: string, quantity: number}>} items
 * @param {import('#/libs/db/index.server.js').Transaction} [tx] - run inside this transaction
 */
export async function incrementInventory(items, tx) {
  const run = async (client) => {
    const trackedItems = await filterTrackedInventoryItems(client, items);
    await lockVariants(client, trackedItems);
    const restocked = [];

    for (const { variantId, quantity } of trackedItems) {
      const { previousTotal, newTotal } = await incrementLocationLevels(
        client,
        variantId,
        quantity
      );

      if (previousTotal <= 0 && newTotal > 0) {
        restocked.push(variantId);
      }
    }

    return restocked;
  };

  const restocked = tx ? await run(tx) : await db.transaction(run);

  for (const variantId of restocked) {
    await queueEmit('inventory.restocked', { variantId });
  }
}

// Re-export location helpers for admin routes.
export {
  createLocation,
  ensureDefaultLocation,
  listInventoryLevelsForVariants,
  listLocations,
  listLocationsWithInventory,
  listRecentVariantsForInventory,
  listVariantInventoryLevels,
  setInventoryLevelQuantity,
} from '#/core/inventory/locations/index.server.js';
