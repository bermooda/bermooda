// app/core/search/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Category,
  ChannelProduct,
  ProductAttribute,
  ProductAttributeValue,
  ProductCategory,
  SalesChannel,
  Slug,
  Translation,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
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
});
