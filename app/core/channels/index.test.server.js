// app/core/channels/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  ChannelPriceOverride,
  ChannelProduct,
  SalesChannel,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/core/settings/index.server.js', {
  getEnabledCurrencies: fn().mockResolvedValue(['USD', 'EUR']),
  getEnabledLocales: fn().mockResolvedValue(['en', 'de']),
});

const {
  __resetChannelCache,
  applyChannelPricesToProducts,
  buildChannelPublishedWhere,
  createChannel,
  getChannel,
  getDefaultChannel,
  isProductPublishedOnChannel,
  listChannels,
  normalizeChannelHandle,
  parseChannelListParams,
  parseCreateChannelInput,
  parseSetChannelPriceOverrideInput,
  resolveChannelFromRequest,
  serializeChannel,
  setChannelPriceOverride,
  setChannelProductPublished,
  updateChannel,
  validateChannelHandle,
} = await import('#/core/channels/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  __resetChannelCache();
});

/** @param {Partial<typeof SalesChannel.$inferInsert>} [values] */
function insertChannel(values = {}) {
  const handle = values.handle ?? crypto.randomUUID().slice(0, 8);
  return insertRow(SalesChannel, { name: handle, handle, ...values });
}

describe('channels', () => {
  it('parseChannelListParams clamps page and limit', () => {
    expect(parseChannelListParams({ page: '0', limit: '999' })).toEqual({
      page: 1,
      limit: 100,
    });
  });

  it('validateChannelHandle rejects invalid handles', () => {
    expect(() => validateChannelHandle('EU Store')).toThrow(/lowercase/);
    expect(validateChannelHandle('eu-store')).toBe('eu-store');
  });

  it('normalizeChannelHandle lowercases and trims', () => {
    expect(normalizeChannelHandle(' EU-Store ')).toBe('eu-store');
  });

  it('parseCreateChannelInput validates enabled currency and locale', async () => {
    await expect(
      parseCreateChannelInput({
        name: 'EU Store',
        handle: 'eu',
        currency: 'GBP',
        locale: 'en',
      })
    ).rejects.toMatchObject({ code: 'CURRENCY_INVALID' });

    await expect(
      parseCreateChannelInput({
        name: 'EU Store',
        handle: 'eu',
        currency: 'USD',
        locale: 'ja',
      })
    ).rejects.toMatchObject({ code: 'LOCALE_INVALID' });
  });

  it('serializeChannel formats timestamps', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    expect(
      serializeChannel({
        id: 'ch1',
        name: 'Default',
        handle: 'default',
        domain: null,
        isDefault: true,
        currency: 'USD',
        locale: 'en',
        active: true,
        createdAt,
        updatedAt: createdAt,
      })
    ).toEqual({
      id: 'ch1',
      name: 'Default',
      handle: 'default',
      domain: null,
      isDefault: true,
      currency: 'USD',
      locale: 'en',
      active: true,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
    });
  });

  it('resolveChannelFromRequest matches an active domain, else the default', async () => {
    const eu = await insertChannel({ handle: 'eu', domain: 'eu.example.com' });
    await insertChannel({
      handle: 'old',
      domain: 'old.example.com',
      active: false,
    });

    const byDomain = await resolveChannelFromRequest(
      new Request('https://eu.example.com/products')
    );
    const fallback = await resolveChannelFromRequest(
      new Request('https://old.example.com/')
    );

    expect(byDomain.id).toBe(eu.id);
    expect(fallback).toMatchObject({ handle: 'default', isDefault: true });
  });

  it('resolveChannelFromRequest answers once per request', async () => {
    await insertChannel({ handle: 'de', domain: 'de.example.com' });
    const request = new Request('https://de.example.com/');

    const [first, second] = await Promise.all([
      resolveChannelFromRequest(request),
      resolveChannelFromRequest(request),
    ]);

    expect(first).toBe(second);
    expect(first.handle).toBe('de');
  });

  it('getDefaultChannel seeds the default channel once', async () => {
    const first = await getDefaultChannel();
    __resetChannelCache();
    const second = await getDefaultChannel();

    expect(second.id).toBe(first.id);
    expect(await db.$count(SalesChannel)).toBe(1);
  });

  it('getChannel throws when missing', async () => {
    await expect(getChannel('missing')).rejects.toMatchObject({
      code: 'CHANNEL_NOT_FOUND',
    });
  });

  it('listChannels returns paginated payload, default first', async () => {
    await insertChannel({ name: 'A', handle: 'a' });
    const main = await insertChannel({
      name: 'Z',
      handle: 'z',
      isDefault: true,
    });

    const result = await listChannels({ page: 1, limit: 1 });

    expect(result).toMatchObject({ total: 2, page: 1, limit: 1 });
    expect(result.channels.map((c) => c.id)).toEqual([main.id]);
  });

  it('createChannel clears other defaults when creating default channel', async () => {
    const old = await insertChannel({ handle: 'old', isDefault: true });

    const channel = await createChannel({
      name: 'EU Store',
      handle: 'eu',
      currency: 'EUR',
      locale: 'de',
      isDefault: true,
    });

    expect(channel).toMatchObject({ handle: 'eu', isDefault: true });
    expect((await getChannel(old.id)).isDefault).toBe(false);
  });

  it('createChannel and updateChannel report handle conflicts', async () => {
    await insertChannel({ handle: 'eu' });
    const other = await insertChannel({ handle: 'us' });

    await expect(
      createChannel({
        name: 'EU',
        handle: 'eu',
        currency: 'EUR',
        locale: 'de',
      })
    ).rejects.toMatchObject({ code: 'CHANNEL_CONFLICT' });
    await expect(
      updateChannel(other.id, { handle: 'eu' })
    ).rejects.toMatchObject({ code: 'CHANNEL_CONFLICT' });
  });

  it('updateChannel moves the default flag', async () => {
    const first = await insertChannel({ isDefault: true });
    const second = await insertChannel();

    const updated = await updateChannel(second.id, {
      isDefault: true,
      name: 'Main',
    });

    expect(updated).toMatchObject({ isDefault: true, name: 'Main' });
    expect((await getChannel(first.id)).isDefault).toBe(false);
  });

  it('isProductPublishedOnChannel respects override, else product publishedAt', async () => {
    const channel = await insertChannel();
    const published = await insertProduct({ publishedAt: new Date() });
    const hidden = await insertProduct({ publishedAt: new Date() });
    const draft = await insertProduct();
    await setChannelProductPublished(channel.id, hidden.id, false);
    await setChannelProductPublished(channel.id, draft.id, true);

    expect(await isProductPublishedOnChannel(published.id, channel.id)).toBe(
      true
    );
    expect(await isProductPublishedOnChannel(hidden.id, channel.id)).toBe(
      false
    );
    expect(await isProductPublishedOnChannel(draft.id, channel.id)).toBe(true);
  });

  it('buildChannelPublishedWhere returns empty object without channelId', () => {
    expect(buildChannelPublishedWhere()).toEqual({});
    expect(buildChannelPublishedWhere('')).toEqual({});
  });

  it('buildChannelPublishedWhere selects the products visible on the channel', async () => {
    const channel = await insertChannel();
    const other = await insertChannel();
    const published = await insertProduct({ publishedAt: new Date() });
    const hidden = await insertProduct({ publishedAt: new Date() });
    const draftOn = await insertProduct();
    await insertProduct();
    const hiddenElsewhere = await insertProduct({ publishedAt: new Date() });
    await insertRow(ChannelProduct, {
      channelId: channel.id,
      productId: hidden.id,
      published: false,
    });
    await insertRow(ChannelProduct, {
      channelId: channel.id,
      productId: draftOn.id,
      published: true,
    });
    await insertRow(ChannelProduct, {
      channelId: other.id,
      productId: hiddenElsewhere.id,
      published: false,
    });

    const rows = await db.query.product.findMany({
      where: buildChannelPublishedWhere(channel.id),
      columns: { id: true },
    });

    expect(rows.map((row) => row.id).sort()).toEqual(
      [published.id, draftOn.id, hiddenElsewhere.id].sort()
    );
  });

  it('applyChannelPricesToProducts replaces variant prices', async () => {
    const channel = await insertChannel();
    const variant = await insertVariant();
    await insertRow(ChannelPriceOverride, {
      channelId: channel.id,
      variantId: variant.id,
      currency: 'USD',
      priceCents: 1999,
    });

    const products = [
      {
        id: variant.productId,
        variants: [
          { id: variant.id, prices: [{ currency: 'USD', priceCents: 2500 }] },
        ],
      },
    ];

    const result = await applyChannelPricesToProducts(
      products,
      channel.id,
      'USD'
    );
    expect(result[0].variants[0].prices[0].priceCents).toBe(1999);
    expect(
      (await applyChannelPricesToProducts(products, channel.id, 'EUR'))[0]
        .variants[0].prices[0].priceCents
    ).toBe(2500);
  });

  it('setChannelPriceOverride validates channel exists, then upserts', async () => {
    await expect(
      setChannelPriceOverride({
        channelId: 'missing',
        variantId: 'v1',
        currency: 'USD',
        priceCents: 1000,
      })
    ).rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' });

    const channel = await insertChannel();
    const variant = await insertVariant();
    const input = {
      channelId: channel.id,
      variantId: variant.id,
      currency: 'USD',
    };
    await setChannelPriceOverride({ ...input, priceCents: 1000 });
    const updated = await setChannelPriceOverride({
      ...input,
      priceCents: 900,
    });

    expect(updated.priceCents).toBe(900);
    expect(await db.$count(ChannelPriceOverride)).toBe(1);
  });

  it('parseSetChannelPriceOverrideInput rejects invalid price', async () => {
    await expect(
      parseSetChannelPriceOverrideInput({
        channelId: 'ch1',
        variantId: 'v1',
        priceCents: 0,
      })
    ).rejects.toMatchObject({ code: 'PRICE_INVALID' });
  });
});
