// app/core/inventory/locations/index.server.js
// Location helpers and inventory-level sync for W7 multi-location inventory.

import { eq, sql } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import { lockRows } from '#/libs/db/lock/index.server.js';
import {
  InventoryLevel,
  Location,
  ProductVariant,
} from '#/libs/db/schema/index.server.js';

/**
 * Default location first, keeping the order of the rest (relational
 * queries order by the table's own columns only).
 *
 * @template {{ location: { isDefault: boolean } }} T
 * @param {T[]} levels
 * @returns {T[]}
 */
function defaultLocationFirst(levels) {
  return levels.sort(
    (a, b) => Number(b.location.isDefault) - Number(a.location.isDefault)
  );
}

const DEFAULT_LOCATION_CODE = 'default';

/**
 * Ensure a default warehouse location exists.
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} [client]
 */
export async function ensureDefaultLocation(client = db) {
  const existing = await client.query.location.findFirst({
    where: { isDefault: true },
  });
  if (existing) return existing;

  const [location] = await client
    .insert(Location)
    .values({
      name: 'Default Warehouse',
      code: DEFAULT_LOCATION_CODE,
      isDefault: true,
      active: true,
    })
    .onConflictDoNothing({ target: Location.code })
    .returning();
  // Another request created it since the check above.
  return (
    location ??
    client.query.location.findFirst({ where: { code: DEFAULT_LOCATION_CODE } })
  );
}

/**
 * Backfill InventoryLevel rows from legacy inventoryCount for a variant.
 * @param {string} variantId
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} [client]
 */
export async function ensureVariantInventoryLevel(variantId, client = db) {
  const location = await ensureDefaultLocation(client);
  const existing = await client.query.inventoryLevel.findFirst({
    where: { variantId, locationId: location.id },
  });
  if (existing) return existing;

  const variant = await client.query.productVariant.findFirst({
    where: { id: variantId },
    columns: { inventoryCount: true },
  });
  if (!variant) return null;

  const [level] = await client
    .insert(InventoryLevel)
    .values({
      variantId,
      locationId: location.id,
      quantity: variant.inventoryCount,
    })
    .onConflictDoNothing({
      target: [InventoryLevel.variantId, InventoryLevel.locationId],
    })
    .returning();
  // Another request created it since the check above.
  return (
    level ??
    client.query.inventoryLevel.findFirst({
      where: { variantId, locationId: location.id },
    })
  );
}

/**
 * Sum location quantities and sync ProductVariant.inventoryCount.
 * @param {string} variantId
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} client
 */
export async function syncVariantInventoryCount(variantId, client) {
  const levels = await client.query.inventoryLevel.findMany({
    where: { variantId },
    columns: { quantity: true },
  });
  const total = levels.reduce((sum, row) => sum + row.quantity, 0);
  oneRow(
    await client
      .update(ProductVariant)
      .set({ inventoryCount: total })
      .where(eq(ProductVariant.id, variantId))
      .returning({ id: ProductVariant.id })
  );
  return total;
}

/**
 * Total available quantity across active locations.
 * @param {string} variantId
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} [client]
 */
export async function getTotalAvailableQuantity(variantId, client = db) {
  const levels = await client.query.inventoryLevel.findMany({
    where: {
      variantId,
      location: { active: true },
    },
    columns: { quantity: true },
  });

  if (levels.length > 0) {
    return levels.reduce((sum, row) => sum + row.quantity, 0);
  }

  const variant = await client.query.productVariant.findFirst({
    where: { id: variantId },
    columns: { inventoryCount: true },
  });
  return variant?.inventoryCount ?? 0;
}

/**
 * Decrement stock from location levels (default location first).
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} client
 * @param {string} variantId
 * @param {number} quantity
 */
export async function decrementLocationLevels(client, variantId, quantity) {
  await ensureVariantInventoryLevel(variantId, client);

  const levels = await client.query.inventoryLevel.findMany({
    where: { variantId, quantity: { gt: 0 } },
    with: { location: true },
    orderBy: { quantity: 'desc' },
  });

  levels.sort((a, b) => {
    if (a.location.isDefault && !b.location.isDefault) return -1;
    if (!a.location.isDefault && b.location.isDefault) return 1;
    return b.quantity - a.quantity;
  });

  let remaining = quantity;
  for (const level of levels) {
    if (remaining <= 0) break;
    if (!level.location.active) continue;

    const take = Math.min(level.quantity, remaining);
    if (take <= 0) continue;

    await client
      .update(InventoryLevel)
      .set({ quantity: sql`${InventoryLevel.quantity} - ${take}` })
      .where(eq(InventoryLevel.id, level.id));
    remaining -= take;
  }

  if (remaining > 0) {
    const available = quantity - remaining;
    const err = new Error('INSUFFICIENT_INVENTORY');
    err.details = [{ variantId, requested: quantity, available }];
    throw err;
  }

  await syncVariantInventoryCount(variantId, client);
}

/**
 * List all locations with inventory summary.
 */
export async function listLocations() {
  const locations = await db.query.location.findMany({
    orderBy: { isDefault: 'desc', name: 'asc' },
    extras: {
      inventoryLevelCount: (location) =>
        db.$count(InventoryLevel, eq(InventoryLevel.locationId, location.id)),
    },
  });
  return locations.map(({ inventoryLevelCount, ...location }) => ({
    ...location,
    _count: { inventoryLevels: Number(inventoryLevelCount) },
  }));
}

/**
 * List locations with nested inventory levels for the admin API.
 */
export async function listLocationsWithInventory() {
  return db.query.location.findMany({
    orderBy: { name: 'asc' },
    with: {
      inventoryLevels: {
        with: {
          variant: { columns: { id: true, sku: true, productId: true } },
        },
      },
    },
  });
}

/**
 * Create a warehouse or fulfillment location.
 *
 * @param {{ name: string, code: string, allowsPickup?: boolean }} data
 */
export async function createLocation({ name, code, allowsPickup = false }) {
  const [location] = await db
    .insert(Location)
    .values({
      name,
      code,
      active: true,
      allowsPickup,
    })
    .returning();
  return location;
}

/**
 * Recent variants for the inventory admin screen.
 *
 * @param {{ take?: number }} [options]
 */
export async function listRecentVariantsForInventory({ take = 50 } = {}) {
  return db.query.productVariant.findMany({
    limit: take,
    orderBy: { updatedAt: 'desc' },
    with: {
      product: true,
      prices: true,
    },
  });
}

/**
 * List inventory levels for many variants in one query.
 *
 * @param {string[]} variantIds
 * @returns {Promise<Record<string, Array<typeof InventoryLevel.$inferSelect & { location: typeof Location.$inferSelect }>>>}
 */
export async function listInventoryLevelsForVariants(variantIds) {
  if (variantIds.length === 0) return {};

  for (const variantId of variantIds) {
    await ensureVariantInventoryLevel(variantId);
  }

  const levels = defaultLocationFirst(
    await db.query.inventoryLevel.findMany({
      where: { variantId: { in: variantIds } },
      with: { location: true },
    })
  );

  const levelsByVariant = {};
  for (const level of levels) {
    if (!levelsByVariant[level.variantId]) {
      levelsByVariant[level.variantId] = [];
    }
    levelsByVariant[level.variantId].push(level);
  }

  return levelsByVariant;
}

/**
 * Set quantity for a variant at a location and sync inventoryCount.
 */
export async function setInventoryLevelQuantity(
  variantId,
  locationId,
  quantity
) {
  return db.transaction(async (tx) => {
    await lockRows(tx, ProductVariant, [variantId]);
    const [level] = await tx
      .insert(InventoryLevel)
      .values({ variantId, locationId, quantity })
      .onConflictDoUpdate({
        target: [InventoryLevel.variantId, InventoryLevel.locationId],
        set: { quantity },
      })
      .returning();
    await syncVariantInventoryCount(variantId, tx);
    return level;
  });
}

/**
 * Set a variant's stock at the default location and sync inventoryCount.
 *
 * @param {string} variantId
 * @param {number} quantity
 */
export async function setDefaultLocationQuantity(variantId, quantity) {
  const location = await ensureDefaultLocation();
  return setInventoryLevelQuantity(variantId, location.id, quantity);
}

/**
 * Set a variant's stock across all locations: the default location takes what
 * the others do not hold.
 *
 * @param {string} variantId
 * @param {number} total
 * @throws {Error} `STOCK_AT_OTHER_LOCATIONS` when the others hold more
 */
export async function setTotalQuantity(variantId, total) {
  const location = await ensureDefaultLocation();
  const others = await db.query.inventoryLevel.findMany({
    where: { variantId, locationId: { ne: location.id } },
    columns: { quantity: true },
  });
  const elsewhere = others.reduce((sum, row) => sum + row.quantity, 0);
  if (elsewhere > 0 && total < elsewhere) {
    throw Object.assign(
      new Error(`Other locations hold ${elsewhere} of this variant`),
      { code: 'STOCK_AT_OTHER_LOCATIONS' }
    );
  }
  return setInventoryLevelQuantity(variantId, location.id, total - elsewhere);
}

/**
 * List inventory levels for a variant across locations.
 */
export async function listVariantInventoryLevels(variantId) {
  await ensureVariantInventoryLevel(variantId);
  return defaultLocationFirst(
    await db.query.inventoryLevel.findMany({
      where: { variantId },
      with: { location: true },
    })
  );
}

/**
 * Increment stock at the default location.
 * @param {import('#/libs/db/index.server.js').DatabaseOrTransaction} client
 * @param {string} variantId
 * @param {number} quantity
 * @returns {Promise<{ previousTotal: number, newTotal: number }>}
 */
export async function incrementLocationLevels(client, variantId, quantity) {
  const location = await ensureDefaultLocation(client);
  await ensureVariantInventoryLevel(variantId, client);

  const previousTotal = await getTotalAvailableQuantity(variantId, client);

  await client
    .insert(InventoryLevel)
    .values({ variantId, locationId: location.id, quantity })
    .onConflictDoUpdate({
      target: [InventoryLevel.variantId, InventoryLevel.locationId],
      set: { quantity: sql`${InventoryLevel.quantity} + ${quantity}` },
    });

  const newTotal = await syncVariantInventoryCount(variantId, client);
  return { previousTotal, newTotal };
}
