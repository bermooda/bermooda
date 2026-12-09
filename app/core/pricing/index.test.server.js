// app/core/pricing/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  ChannelPriceOverride,
  PriceList,
  PriceListEntry,
  SalesChannel,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/core/channels/index.server.js', {
  getChannelPriceOverride: fn(),
});

await mockModule('#/core/catalog/translations.server.js', {
  loadProductTitleMap: fn(),
});

const { loadProductTitleMap } =
  await import('#/core/catalog/translations.server.js');
const { getChannelPriceOverride } =
  await import('#/core/channels/index.server.js');
const {
  addCustomerToGroup,
  applyPriceListToCartLines,
  createCustomerGroup,
  createPriceList,
  getCustomerGroup,
  listCustomerGroups,
  listPriceLists,
  removeCustomerFromGroup,
  upsertPriceListEntry,
  buildPriceListGroupWhere,
  getCustomerGroupIds,
  getPriceList,
  isPriceListActive,
  pickBestVariantPrice,
  resolveCustomerGroupIds,
  resolveVariantPrice,
  resolveVariantPrices,
} = await import('#/core/pricing/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  getChannelPriceOverride.mockResolvedValue(null);
});

/**
 * A variant with a USD base price.
 *
 * @param {number} priceCents
 */
async function pricedVariant(priceCents) {
  const variant = await insertVariant();
  await insertRow(VariantPrice, {
    variantId: variant.id,
    currency: 'USD',
    priceCents,
  });
  return variant;
}

/** @param {string} [handle] */
function insertGroup(handle = 'wholesale') {
  return createCustomerGroup({ name: handle, handle });
}

describe('isPriceListActive', () => {
  it('returns false when inactive or outside schedule window', () => {
    const now = new Date('2026-01-15T12:00:00Z');

    expect(isPriceListActive({ active: false }, now)).toBe(false);
    expect(
      isPriceListActive(
        { active: true, startsAt: new Date('2026-02-01T00:00:00Z') },
        now
      )
    ).toBe(false);
    expect(
      isPriceListActive(
        { active: true, expiresAt: new Date('2026-01-01T00:00:00Z') },
        now
      )
    ).toBe(false);
    expect(
      isPriceListActive(
        {
          active: true,
          startsAt: new Date('2026-01-01T00:00:00Z'),
          expiresAt: new Date('2026-02-01T00:00:00Z'),
        },
        now
      )
    ).toBe(true);
  });
});

describe('buildPriceListGroupWhere', () => {
  it('includes global lists and optional group filters', () => {
    expect(buildPriceListGroupWhere([])).toEqual([
      { customerGroupId: { isNull: true } },
    ]);
    expect(buildPriceListGroupWhere(['g1', 'g2'])).toEqual([
      { customerGroupId: { isNull: true } },
      { customerGroupId: { in: ['g1', 'g2'] } },
    ]);
  });
});

describe('pickBestVariantPrice', () => {
  it('prefers the lowest applicable price across sources', () => {
    const result = pickBestVariantPrice({
      basePriceCents: 1000,
      channelPriceCents: 900,
      channelId: 'ch_1',
      priceLists: [
        {
          id: 'pl1',
          active: true,
          startsAt: null,
          expiresAt: null,
          entries: [{ variantId: 'v1', minQuantity: 1, priceCents: 800 }],
        },
      ],
      variantId: 'v1',
      quantity: 2,
    });

    expect(result).toEqual({
      priceCents: 800,
      source: 'price_list',
      priceListId: 'pl1',
      channelId: undefined,
    });
  });

  it('returns channel pricing when no base price exists', () => {
    expect(
      pickBestVariantPrice({
        channelPriceCents: 750,
        channelId: 'ch_1',
        priceLists: [],
        variantId: 'v1',
      })
    ).toEqual({
      priceCents: 750,
      source: 'channel',
      priceListId: undefined,
      channelId: 'ch_1',
    });
  });
});

describe('resolveVariantPrice', () => {
  it('returns base price when no price lists apply', async () => {
    const variant = await pricedVariant(1000);

    const result = await resolveVariantPrice({
      variantId: variant.id,
      currency: 'USD',
      quantity: 1,
    });

    expectEqual(result, { priceCents: 1000, source: 'base' });
  });

  it('uses the lower entry of an active list for the customer group or everyone', async () => {
    const variant = await pricedVariant(1000);
    const group = await insertGroup();
    const other = await insertGroup('vip');
    const groupList = await createPriceList({
      name: 'Wholesale',
      currency: 'USD',
      customerGroupId: group.id,
    });
    const vipList = await createPriceList({
      name: 'VIP',
      currency: 'USD',
      customerGroupId: other.id,
    });
    await upsertPriceListEntry({
      priceListId: groupList.id,
      variantId: variant.id,
      priceCents: 800,
    });
    await upsertPriceListEntry({
      priceListId: vipList.id,
      variantId: variant.id,
      priceCents: 100,
    });

    const result = await resolveVariantPrice({
      variantId: variant.id,
      currency: 'USD',
      quantity: 2,
      customerGroupIds: [group.id],
    });

    expectEqual(result, {
      priceCents: 800,
      source: 'price_list',
      priceListId: groupList.id,
    });
    expectEqual(
      await resolveVariantPrice({ variantId: variant.id, currency: 'USD' }),
      { priceCents: 1000, source: 'base' }
    );
  });

  it('uses channel override via channels helper', async () => {
    const variant = await pricedVariant(1000);
    getChannelPriceOverride.mockResolvedValue({ priceCents: 850 });

    const result = await resolveVariantPrice({
      variantId: variant.id,
      currency: 'USD',
      salesChannelId: 'ch_1',
    });

    expect(getChannelPriceOverride).toHaveBeenCalledWith(
      'ch_1',
      variant.id,
      'USD'
    );
    expectEqual(result, {
      priceCents: 850,
      source: 'channel',
      channelId: 'ch_1',
    });
  });
});

describe('resolveVariantPrices', () => {
  it('batch-resolves prices for multiple lines with channel overrides', async () => {
    const v1 = await pricedVariant(1000);
    const v2 = await pricedVariant(500);
    const channel = await insertRow(SalesChannel, { name: 'EU', handle: 'eu' });
    await insertRow(ChannelPriceOverride, {
      channelId: channel.id,
      variantId: v2.id,
      currency: 'USD',
      priceCents: 450,
    });

    const result = await resolveVariantPrices(
      [
        { variantId: v1.id, quantity: 1 },
        { variantId: v2.id, quantity: 3 },
      ],
      { currency: 'USD', salesChannelId: channel.id }
    );

    expectEqual(result.get(`${v1.id}:1`), { priceCents: 1000, source: 'base' });
    expectEqual(result.get(`${v2.id}:3`), {
      priceCents: 450,
      source: 'channel',
      channelId: channel.id,
    });
  });
});

describe('applyPriceListToCartLines', () => {
  it('updates line snapshots from batched pricing', async () => {
    const variant = await pricedVariant(900);

    const cart = {
      currency: 'USD',
      lines: [{ variantId: variant.id, quantity: 2, priceCentsSnapshot: 1000 }],
    };

    const priced = await applyPriceListToCartLines(cart, {
      customerGroupIds: ['g1'],
    });

    expect(priced.lines[0].priceCentsSnapshot).toBe(900);
  });
});

describe('customer groups', () => {
  it('getCustomerGroupIds returns empty array without customerId', async () => {
    expect(await getCustomerGroupIds()).toEqual([]);
  });

  it('adds, lists, counts and removes members', async () => {
    const customer = await insertCustomer();
    const wholesale = await insertGroup('wholesale');
    const vip = await insertGroup('vip');
    await addCustomerToGroup(wholesale.id, customer.id);
    await addCustomerToGroup(wholesale.id, customer.id);
    await addCustomerToGroup(vip.id, customer.id);
    await createPriceList({
      name: 'W',
      currency: 'USD',
      customerGroupId: wholesale.id,
    });

    expect((await getCustomerGroupIds(customer.id)).sort()).toEqual(
      [wholesale.id, vip.id].sort()
    );
    const groups = await listCustomerGroups();
    expect(groups.map((g) => [g.handle, g._count])).toEqual([
      ['vip', { members: 1, priceLists: 0 }],
      ['wholesale', { members: 1, priceLists: 1 }],
    ]);
    const detail = await getCustomerGroup(wholesale.id);
    expect(detail?.members[0].customer.id).toBe(customer.id);

    await removeCustomerFromGroup(vip.id, customer.id);
    expect(await getCustomerGroupIds(customer.id)).toEqual([wholesale.id]);
    await expect(
      removeCustomerFromGroup(vip.id, customer.id)
    ).rejects.toMatchObject({ code: 'DB_RECORD_NOT_FOUND' });
    expect(await getCustomerGroup('missing')).toBeNull();
  });

  it('resolveCustomerGroupIds prefers explicit ids over customer lookup', async () => {
    const customer = await insertCustomer();
    const group = await insertGroup();
    await addCustomerToGroup(group.id, customer.id);

    await expect(
      resolveCustomerGroupIds({
        customerId: customer.id,
        customerGroupId: 'g-single',
        customerGroupIds: ['g-explicit'],
      })
    ).resolves.toEqual(['g-explicit']);
    await expect(
      resolveCustomerGroupIds({ customerId: customer.id })
    ).resolves.toEqual([group.id]);
  });
});

describe('price lists', () => {
  it('getPriceList returns null when the price list is missing', async () => {
    await expect(getPriceList('missing')).resolves.toBeNull();
    expect(loadProductTitleMap).not.toHaveBeenCalled();
  });

  it('lists price lists by priority with entry counts', async () => {
    const variant = await insertVariant();
    const low = await createPriceList({
      name: 'Low',
      currency: 'USD',
      priority: 1,
    });
    await createPriceList({ name: 'High', currency: 'USD', priority: 5 });
    await upsertPriceListEntry({
      priceListId: low.id,
      variantId: variant.id,
      priceCents: 100,
    });
    await upsertPriceListEntry({
      priceListId: low.id,
      variantId: variant.id,
      priceCents: 90,
    });

    const lists = await listPriceLists();

    expect(lists.map((list) => [list.name, list._count.entries])).toEqual([
      ['High', 0],
      ['Low', 1],
    ]);
    expect(await db.$count(PriceListEntry)).toBe(1);
  });

  it('attaches translated product titles to entries', async () => {
    const variant = await insertVariant({ sku: 'SKU-1' });
    const list = await insertRow(PriceList, {
      name: 'Wholesale',
      currency: 'USD',
    });
    await upsertPriceListEntry({
      priceListId: list.id,
      variantId: variant.id,
      priceCents: 500,
    });
    loadProductTitleMap.mockResolvedValue(
      new Map([[variant.productId, 'Blue Shirt']])
    );

    const result = await getPriceList(list.id);

    expect(loadProductTitleMap).toHaveBeenCalledWith([variant.productId], 'en');
    expect(result._count).toEqual({ entries: 1 });
    expect(result.customerGroup).toBeNull();
    expect(result.entries[0].variant).toEqual({
      id: variant.id,
      sku: 'SKU-1',
      product: { id: variant.productId, title: 'Blue Shirt' },
    });
  });
});
