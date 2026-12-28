// app/core/search/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Category,
  ChannelPriceOverride,
  ChannelProduct,
  ProductAttribute,
  ProductAttributeValue,
  ProductCategory,
  SalesChannel,
  Slug,
  Translation,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';
await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn(), debug: fn() },
});

const {
  __resetRegistry,
  _registry,
  dbProvider,
  getProvider,
  registerProvider,
  search,
  setDefaultProvider,
} = await import('#/core/search/index.server.js');

// ---------------------------------------------------------------------------
// Import module under test after mocks are registered.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeProvider(name = 'test') {
  return { name, search: fn() };
}

// ---------------------------------------------------------------------------
// Registry tests
// ---------------------------------------------------------------------------

describe('search registry', () => {
  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
  });

  it('registerProvider + getProvider returns the same object', () => {
    const p = makeProvider();
    registerProvider('foo', p);
    expect(getProvider('foo')).toBe(p);
  });

  it('registerProvider throws for empty id', () => {
    expect(() => registerProvider('', makeProvider())).toThrow(
      'Provider id must be a non-empty string'
    );
  });

  it('registerProvider throws for non-object provider', () => {
    expect(() => registerProvider('foo', null)).toThrow(
      'Provider must be an object'
    );
  });

  it('getProvider throws for unknown id', () => {
    expect(() => getProvider('nonexistent')).toThrow(
      'Search provider "nonexistent" is not registered'
    );
  });

  it('first registered provider becomes default', () => {
    const p = makeProvider();
    p.search.mockResolvedValue({ products: [], total: 0, facets: {} });
    registerProvider('first', p);
    registerProvider('second', makeProvider());
    search({});
    expect(p.search).toHaveBeenCalledTimes(1);
  });

  it('setDefaultProvider switches the default', () => {
    const p1 = makeProvider('p1');
    const p2 = makeProvider('p2');
    p2.search.mockResolvedValue({ products: [], total: 0, facets: {} });
    registerProvider('p1', p1);
    registerProvider('p2', p2);
    setDefaultProvider('p2');
    search({});
    expect(p2.search).toHaveBeenCalledTimes(1);
    expect(p1.search).not.toHaveBeenCalled();
  });

  it('setDefaultProvider throws for unknown id', () => {
    expect(() => setDefaultProvider('ghost')).toThrow(
      'Search provider "ghost" is not registered'
    );
  });

  it('search throws when no provider is registered', () => {
    expect(() => search({})).toThrow('No search provider registered');
  });

  it('search delegates params to the default provider', () => {
    const p = makeProvider();
    p.search.mockResolvedValue({ products: [], total: 0, facets: {} });
    registerProvider('myp', p);
    const params = { query: 'shirt', page: 2 };
    search(params);
    expect(p.search).toHaveBeenCalledWith(params);
  });

  it('__resetRegistry clears all providers and resets default', () => {
    registerProvider('a', makeProvider());
    __resetRegistry();
    expect(_registry.size).toBe(0);
    expect(() => search({})).toThrow('No search provider registered');
  });

  it('_registry is exported for direct inspection', () => {
    registerProvider('z', makeProvider());
    expect(_registry.has('z')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// dbProvider tests
// ---------------------------------------------------------------------------

describe('dbProvider.search', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  /**
   * A published product with one variant.
   *
   * @param {{
   *   title?: string,
   *   sku?: string,
   *   price?: number,
   *   stock?: number,
   *   position?: number,
   *   createdAt?: Date,
   *   publishedAt?: Date | null,
   * }} [options]
   */
  async function product({
    title,
    sku,
    price,
    stock = 1,
    position = 0,
    createdAt,
    publishedAt = new Date(),
  } = {}) {
    const row = await insertProduct({ publishedAt, position, createdAt });
    const variant = await insertVariant({
      productId: row.id,
      sku,
      inventoryTracked: true,
      inventoryCount: stock,
    });
    if (title) {
      await insertRow(Translation, {
        entityType: 'product',
        entityId: row.id,
        locale: 'en',
        field: 'title',
        value: title,
      });
    }
    if (price != null) {
      await insertRow(VariantPrice, {
        variantId: variant.id,
        currency: 'USD',
        priceCents: price,
      });
    }
    return row;
  }

  /** @param {{ products: Array<{ id: string }> }} result */
  const ids = (result) => result.products.map((p) => p.id);

  it('returns empty results when no products match', async () => {
    await product({ title: 'Hat' });

    const result = await dbProvider.search({ query: 'xyz' });
    expect(result).toMatchObject({ products: [], total: 0 });
    expect(result.facets).toBeDefined();
  });

  it('returns every published product without a query', async () => {
    const a = await product({ position: 0 });
    const b = await product({ position: 1 });
    await product({ publishedAt: null });

    const result = await dbProvider.search({ query: '' });

    expect(ids(result)).toEqual([a.id, b.id]);
    expect(result.total).toBe(2);
  });

  it('matches translated titles and SKUs', async () => {
    const shirt = await product({ title: 'Blue Shirt' });
    const sku = await product({ title: 'Socks', sku: 'SKU123' });
    await product({ title: 'Hat' });

    expect(
      ids(await dbProvider.search({ query: 'shirt', locale: 'en' }))
    ).toEqual([shirt.id]);
    expect(ids(await dbProvider.search({ query: 'sku123' }))).toEqual([sku.id]);
  });

  it('intersects text matches and the price range', async () => {
    await product({ title: 'Cheap Shirt', price: 500 });
    const mid = await product({ title: 'Nice Shirt', price: 2000 });
    await product({ title: 'Nice Hat', price: 2000 });

    const result = await dbProvider.search({
      query: 'shirt',
      currency: 'USD',
      filters: { priceMin: 1000, priceMax: 5000 },
    });

    expect(ids(result)).toEqual([mid.id]);
  });

  it('applies categoryId and productIds filters', async () => {
    const category = await insertRow(Category, {});
    const inCategory = await product();
    const other = await product();
    await insertRow(ProductCategory, {
      productId: inCategory.id,
      categoryId: category.id,
    });

    expect(
      ids(await dbProvider.search({ filters: { categoryId: category.id } }))
    ).toEqual([inCategory.id]);
    expect(
      ids(await dbProvider.search({ filters: { productIds: [other.id] } }))
    ).toEqual([other.id]);
    expect(
      ids(await dbProvider.search({ filters: { productIds: [] } }))
    ).toEqual([]);
  });

  it('applies the channel publish filter', async () => {
    const channel = await insertRow(SalesChannel, {
      name: 'EU',
      handle: 'eu',
    });
    const visible = await product();
    const hidden = await product();
    await insertRow(ChannelProduct, {
      channelId: channel.id,
      productId: hidden.id,
      published: false,
    });

    const result = await dbProvider.search({
      filters: { channelId: channel.id },
    });

    expect(ids(result)).toEqual([visible.id]);
  });

  it('applies the in-stock filter', async () => {
    const inStock = await product({ stock: 3 });
    await product({ stock: 0 });

    const result = await dbProvider.search({ filters: { inStock: true } });

    expect(ids(result)).toEqual([inStock.id]);
  });

  it('applies attribute filters', async () => {
    const red = await product();
    const green = await product();
    for (const [productId, value] of [
      [red.id, 'Red'],
      [green.id, 'Green'],
    ]) {
      const attribute = await insertRow(ProductAttribute, {
        productId,
        name: 'Color',
      });
      await insertRow(ProductAttributeValue, {
        attributeId: attribute.id,
        value,
      });
    }

    const result = await dbProvider.search({
      filters: { attributes: { Color: ['Red', 'Blue'] } },
    });

    expect(ids(result)).toEqual([red.id]);
    expect(result.facets.attributes).toEqual([
      {
        name: 'Color',
        values: [{ value: 'Red', count: 1 }],
      },
    ]);
  });

  it('paginates and sorts by newest or price', async () => {
    const old = await product({
      price: 300,
      createdAt: new Date('2026-01-01'),
    });
    const mid = await product({
      price: 100,
      createdAt: new Date('2026-01-02'),
    });
    const fresh = await product({
      price: 200,
      createdAt: new Date('2026-01-03'),
    });

    const page = await dbProvider.search({ sort: 'newest', page: 2, limit: 1 });
    expect(ids(page)).toEqual([mid.id]);
    expect(page.total).toBe(3);

    const cheapest = await dbProvider.search({
      sort: 'price_asc',
      currency: 'USD',
    });
    expect(ids(cheapest)).toEqual([mid.id, fresh.id, old.id]);
  });

  it('hydrates products with translations when locale provided', async () => {
    const shirt = await product({ title: 'Test Shirt' });
    await insertRow(Slug, {
      entityType: 'product',
      entityId: shirt.id,
      locale: 'en',
      slug: 'test-shirt',
      canonical: true,
    });

    const { products } = await dbProvider.search({ query: '', locale: 'en' });

    expect(products[0].title).toBe('Test Shirt');
    expect(products[0].slug).toBe('test-shirt');
  });

  it('builds facets for categories, prices and availability', async () => {
    const category = await insertRow(Category, {});
    const withStock = await product({ price: 500, stock: 5 });
    await product({ price: 1500, stock: 0 });
    await insertRow(ProductCategory, {
      productId: withStock.id,
      categoryId: category.id,
    });

    const { facets } = await dbProvider.search({ query: '' });

    expect(facets.availability).toEqual({ inStock: 1, total: 2 });
    expect(facets.price).toEqual({ min: 500, max: 1500 });
    expect(facets.categories).toEqual([
      { id: category.id, name: category.id, count: 1 },
    ]);
  });

  it('counts facets over every match, not just the page', async () => {
    const [big, small] = [
      await insertRow(Category, {}),
      await insertRow(Category, {}),
    ];
    const made = [];
    for (const [price, stock, categories, colors] of [
      [500, 1, [big, small], ['Red', 'Blue']],
      [900, 0, [big], ['Red']],
      [4000, 2, [big], ['Red']],
    ]) {
      const row = await product({ title: 'Shirt', price, stock });
      made.push(row);
      for (const category of categories) {
        await insertRow(ProductCategory, {
          productId: row.id,
          categoryId: category.id,
        });
      }
      const attribute = await insertRow(ProductAttribute, {
        productId: row.id,
        name: 'Color',
      });
      for (const value of colors) {
        await insertRow(ProductAttributeValue, {
          attributeId: attribute.id,
          value,
        });
      }
    }
    // More variants of the first product: a dearer one, one in another
    // currency, and one that is never out of stock.
    const dear = await insertVariant({ productId: made[0].id, position: 1 });
    await insertRow(VariantPrice, {
      variantId: dear.id,
      currency: 'USD',
      priceCents: 9000,
    });
    await insertRow(VariantPrice, {
      variantId: dear.id,
      currency: 'JPY',
      priceCents: 990000,
    });
    await insertVariant({ productId: made[1].id, inventoryTracked: false });
    const size = await insertRow(ProductAttribute, {
      productId: made[0].id,
      name: 'Aspect',
    });
    await insertRow(ProductAttributeValue, {
      attributeId: size.id,
      value: 'Wide',
    });
    // Never counted: an unpublished product and one the query does not match.
    await product({ title: 'Shirt', price: 1, publishedAt: null });
    await product({ title: 'Hat', price: 2 });

    const { facets, total, products } = await dbProvider.search({
      query: 'shirt',
      locale: 'en',
      currency: 'USD',
      limit: 1,
    });

    expect(products).toHaveLength(1);
    expect(total).toBe(3);
    expect(facets).toEqual({
      categories: [
        { id: big.id, name: big.id, count: 3 },
        { id: small.id, name: small.id, count: 1 },
      ],
      price: { min: 500, max: 9000 },
      attributes: [
        { name: 'Aspect', values: [{ value: 'Wide', count: 1 }] },
        {
          name: 'Color',
          values: [
            { value: 'Red', count: 3 },
            { value: 'Blue', count: 1 },
          ],
        },
      ],
      availability: { inStock: 3, total: 3 },
    });

    const anyCurrency = await dbProvider.search({ query: 'shirt' });
    expect(anyCurrency.facets.price).toEqual({ min: 500, max: 990000 });
  });

  it('answers empty facets when nothing matches', async () => {
    await product({ title: 'Hat', price: 100 });

    const { facets } = await dbProvider.search({ query: 'xyz' });

    expect(facets).toEqual({
      categories: [],
      price: { min: 0, max: 0 },
      attributes: [],
      availability: { inStock: 0, total: 0 },
    });
  });

  it('names category facets by their title', async () => {
    const category = await insertRow(Category, {});
    await insertRow(Translation, {
      entityType: 'category',
      entityId: category.id,
      locale: 'en',
      field: 'title',
      value: 'Hats',
    });
    const row = await product();
    await insertRow(ProductCategory, {
      productId: row.id,
      categoryId: category.id,
    });

    const { facets } = await dbProvider.search({ locale: 'en' });

    expect(facets.categories).toEqual([
      { id: category.id, name: 'Hats', count: 1 },
    ]);
  });

  describe('prices', () => {
    /**
     * Search page by page, as a shopper does.
     *
     * @param {Record<string, any>} params
     */
    async function everyPage(params) {
      const all = [];
      for (let page = 1; ; page += 1) {
        const { products } = await dbProvider.search({
          currency: 'USD',
          limit: 2,
          ...params,
          page,
        });
        if (products.length === 0) return all;
        all.push(...products);
      }
    }

    const shownPrices = (products) =>
      products.map((p) => p.variants[0]?.prices[0]?.priceCents ?? null);

    it('sorts by price across pages, unpriced products last', async () => {
      for (const price of [900, 100, undefined, 500, 300, 700]) {
        await product({ price });
      }

      expect(shownPrices(await everyPage({ sort: 'price_asc' }))).toEqual([
        100,
        300,
        500,
        700,
        900,
        null,
      ]);
      expect(shownPrices(await everyPage({ sort: 'price_desc' }))).toEqual([
        900,
        700,
        500,
        300,
        100,
        null,
      ]);
    });

    it('sorts by the price it shows: first variant, channel override', async () => {
      const channel = await insertRow(SalesChannel, {
        name: 'EU',
        handle: 'eu',
      });
      const filters = { channelId: channel.id };
      // Cheap only in its second variant, which a listing does not show.
      const dear = await product({ price: 800 });
      const second = await insertVariant({ productId: dear.id, position: 1 });
      await insertRow(VariantPrice, {
        variantId: second.id,
        currency: 'USD',
        priceCents: 1,
      });
      const plain = await product({ price: 500 });
      const reduced = await product({ price: 900 });
      const channelOnly = await product();
      for (const [row, priceCents] of [
        [reduced, 200],
        [channelOnly, 600],
      ]) {
        const variant = await db.query.productVariant.findFirst({
          where: { productId: row.id },
        });
        await insertRow(ChannelPriceOverride, {
          channelId: channel.id,
          variantId: variant.id,
          currency: 'USD',
          priceCents,
        });
      }

      const products = await everyPage({ sort: 'price_asc', filters });

      expect(ids({ products })).toEqual([
        reduced.id,
        plain.id,
        channelOnly.id,
        dear.id,
      ]);
      expect(shownPrices(products)).toEqual([200, 500, 600, 800]);

      const inRange = await dbProvider.search({
        currency: 'USD',
        filters: { ...filters, priceMin: 150, priceMax: 250 },
      });
      expect(ids(inRange)).toEqual([reduced.id]);
      expect(inRange.facets.price).toEqual({ min: 200, max: 200 });
      // The variant's own price is not what this channel charges.
      expect(
        (
          await dbProvider.search({
            currency: 'USD',
            filters: { ...filters, priceMin: 850 },
          })
        ).total
      ).toBe(0);
    });

    it('shows and sorts by the oldest of variants that share a position', async () => {
      const row = await product();
      const [older, newer] = ['2026-01-01', '2026-01-02'].map(
        (date) => new Date(date)
      );
      const make = async (createdAt, priceCents) => {
        const variant = await insertVariant({
          productId: row.id,
          position: -1,
          createdAt,
        });
        await insertRow(VariantPrice, {
          variantId: variant.id,
          currency: 'USD',
          priceCents,
        });
      };
      await make(newer, 100);
      await make(older, 700);
      await product({ price: 400 });

      expect(shownPrices(await everyPage({ sort: 'price_asc' }))).toEqual([
        400, 700,
      ]);
    });
  });

  it('keeps products that compare equal in one order across pages', async () => {
    const createdAt = new Date('2026-01-01');
    for (const id of ['e', 'c', 'a', 'd', 'b']) {
      await insertProduct({ id, createdAt, publishedAt: new Date() });
    }

    for (const sort of ['relevance', 'newest', 'price_asc', 'price_desc']) {
      const seen = [];
      for (const page of [1, 2, 3]) {
        seen.push(...ids(await dbProvider.search({ sort, page, limit: 2 })));
      }
      expect(seen).toEqual(['a', 'b', 'c', 'd', 'e']);
    }
  });

  it('takes a collection larger than the parameter limit of a statement', async () => {
    const row = await product();
    await product();
    const productIds = Array.from({ length: 70_000 }, (_, i) => `missing-${i}`);

    const result = await dbProvider.search({
      filters: { productIds: [...productIds, row.id] },
    });

    expect(ids(result)).toEqual([row.id]);
    expect(result.total).toBe(1);
  });
});
