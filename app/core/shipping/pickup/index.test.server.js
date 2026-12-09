import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { InventoryLevel } from '#/libs/db/schema/index.server.js';
import { pickupProvider } from '#/core/shipping/pickup/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import {
  insertLocation,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

describe('pickupProvider.getQuotes', () => {
  /** @type {{ id: string }} */
  let variant;

  beforeEach(async () => {
    await resetDatabase();
    variant = await insertVariant({ inventoryTracked: true });
  });

  /** @param {number} quantity */
  function cart(quantity) {
    return { lines: [{ variantId: variant.id, quantity }] };
  }

  it('returns pickup options for active pickup locations with stock, default first', async () => {
    const address = { line1: '1 Main St', city: 'Sydney' };
    const other = await insertLocation({ name: 'A Store', allowsPickup: true });
    const main = await insertLocation({
      name: 'Downtown Store',
      allowsPickup: true,
      isDefault: true,
      addressJson: JSON.stringify(address),
    });
    await insertLocation({ name: 'Closed', allowsPickup: true, active: false });
    await insertLocation({ name: 'Warehouse', allowsPickup: false });
    for (const location of [other, main]) {
      await insertRow(InventoryLevel, {
        variantId: variant.id,
        locationId: location.id,
        quantity: 5,
      });
    }

    const quotes = await pickupProvider.getQuotes({ cart: cart(2) });

    expect(quotes.map((quote) => quote.id)).toEqual([
      `pickup:${main.id}`,
      `pickup:${other.id}`,
    ]);
    expect(quotes[0]).toMatchObject({
      providerId: 'pickup',
      name: 'Pick up at Downtown Store',
      priceCents: 0,
      pickupLocationId: main.id,
      pickupAddress: address,
    });
  });

  it('skips locations without sufficient stock or any stock record', async () => {
    const low = await insertLocation({ allowsPickup: true });
    await insertLocation({ allowsPickup: true });
    await insertRow(InventoryLevel, {
      variantId: variant.id,
      locationId: low.id,
      quantity: 1,
    });

    await expect(pickupProvider.getQuotes({ cart: cart(2) })).resolves.toEqual(
      []
    );
  });

  it('ignores stock for untracked variants', async () => {
    const untracked = await insertVariant({ inventoryTracked: false });
    await insertLocation({ allowsPickup: true });

    const quotes = await pickupProvider.getQuotes({
      cart: { lines: [{ variantId: untracked.id, quantity: 3 }] },
    });

    expect(quotes).toHaveLength(1);
  });
});
