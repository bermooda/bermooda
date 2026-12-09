// app/core/collections/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { containsFilter } from '#/libs/db/filters/index.server.js';
import {
  ProductTag,
  ProductTagAssignment,
  Translation,
} from '#/libs/db/schema/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import { insertProduct, insertRow } from '#/test/helpers/rows.js';

const {
  buildCollectionSearchWhere,
  createCollection,
  deleteCollection,
  getCollection,
  getCollectionByHandle,
  listCollections,
  parseCreateCollectionInput,
  parseUpdateCollectionInput,
  updateCollection,
} = await import('#/core/collections/index.server.js');

describe('collections helpers', () => {
  beforeEach(resetDatabase);

  describe('parseCreateCollectionInput', () => {
    it('parses manual collection form values', () => {
      expect(
        parseCreateCollectionInput({
          handle: ' summer ',
          title: ' Summer ',
          description: ' Hot picks ',
          collectionType: 'manual',
          productIds: 'prod-1, prod-2',
        })
      ).toEqual({
        handle: 'summer',
        title: 'Summer',
        description: 'Hot picks',
        collectionType: 'manual',
        productIds: ['prod-1', 'prod-2'],
        rules: null,
      });
    });

    it('parses smart collection rules from API payloads', () => {
      expect(
        parseCreateCollectionInput({
          handle: 'sale',
          title: 'Sale',
          collectionType: 'smart',
          rules: {
            match: 'any',
            conditions: [
              { type: 'tag', value: 'sale' },
              { type: 'in_stock', value: 'true' },
            ],
          },
        })
      ).toEqual({
        handle: 'sale',
        title: 'Sale',
        description: '',
        collectionType: 'smart',
        productIds: [],
        rules: {
          match: 'any',
          conditions: [
            { type: 'tag', value: 'sale' },
            { type: 'in_stock', value: true },
          ],
        },
      });
    });
  });

  describe('parseUpdateCollectionInput', () => {
    it('normalizes published and productIds fields', () => {
      expect(
        parseUpdateCollectionInput({
          published: 'true',
          productIds: ['prod-1'],
          rules: {
            match: 'all',
            conditions: [{ type: 'price_max', value: '1000' }],
          },
        })
      ).toEqual({
        published: true,
        productIds: ['prod-1'],
        rules: {
          match: 'all',
          conditions: [{ type: 'price_max', value: 1000 }],
        },
      });
    });
  });

  describe('buildCollectionSearchWhere', () => {
    it('returns empty where without query', async () => {
      expect(await buildCollectionSearchWhere()).toEqual({});
    });

    it('searches handle and translated titles', async () => {
      await insertRow(Translation, {
        entityType: 'collection',
        entityId: 'col-1',
        locale: 'en',
        field: 'title',
        value: 'Summer Sale',
      });

      expect(await buildCollectionSearchWhere('summer')).toEqual({
        OR: [{ handle: containsFilter('summer') }, { id: { in: ['col-1'] } }],
      });
      expect(await buildCollectionSearchWhere('winter')).toEqual({
        OR: [{ handle: containsFilter('winter') }],
      });
    });
  });
});

describe('collections', () => {
  beforeEach(resetDatabase);

  it('creates a manual collection with title, slug and ordered products', async () => {
    const [a, b] = [await insertProduct(), await insertProduct()];

    const collection = await createCollection({
      handle: 'summer',
      title: 'Summer',
      description: 'Hot picks',
      collectionType: 'manual',
      productIds: [b.id, a.id],
    });

    const loaded = await getCollection(collection.id);
    expect(loaded).toMatchObject({
      handle: 'summer',
      title: 'Summer',
      description: 'Hot picks',
      rules: null,
      productIds: [b.id, a.id],
    });
    expect((await getCollectionByHandle('summer'))?.id).toBe(collection.id);
    expect(await getCollection('missing')).toBeNull();
  });

  it('fills a smart collection from its rules', async () => {
    const tag = await insertRow(ProductTag, { name: 'sale' });
    const tagged = await insertProduct({ publishedAt: new Date() });
    await insertProduct({ publishedAt: new Date() });
    const draft = await insertProduct();
    for (const product of [tagged, draft]) {
      await insertRow(ProductTagAssignment, {
        productId: product.id,
        tagId: tag.id,
      });
    }

    const collection = await createCollection({
      handle: 'sale',
      title: 'Sale',
      collectionType: 'smart',
      rules: { match: 'all', conditions: [{ type: 'tag', value: 'sale' }] },
    });

    expect((await getCollection(collection.id))?.productIds).toEqual([
      tagged.id,
    ]);
  });

  it('lists collections with product counts, search and publication filter', async () => {
    const product = await insertProduct();
    const summer = await createCollection({
      handle: 'summer',
      title: 'Summer',
      productIds: [product.id],
    });
    await createCollection({ handle: 'winter', title: 'Cold Days' });
    await updateCollection(summer.id, { published: false });

    const all = await listCollections();
    const published = await listCollections({ publishedOnly: true });
    const search = await listCollections({ q: 'cold' });

    expect(all.total).toBe(2);
    expect(
      all.collections.map((c) => [c.handle, c.title, c._count.products])
    ).toEqual([
      ['winter', 'Cold Days', 0],
      ['summer', 'Summer', 1],
    ]);
    expect(published.collections.map((c) => c.handle)).toEqual(['winter']);
    expect(search.collections.map((c) => c.handle)).toEqual(['winter']);
  });

  it('updates handle, title and products, and deletes', async () => {
    const [a, b] = [await insertProduct(), await insertProduct()];
    const collection = await createCollection({
      handle: 'summer',
      title: 'Summer',
      productIds: [a.id],
    });

    const updated = await updateCollection(collection.id, {
      handle: 'summer-2',
      title: 'Summer 2',
      productIds: [b.id],
    });

    expect(updated.handle).toBe('summer-2');
    expect(await getCollection(collection.id)).toMatchObject({
      title: 'Summer 2',
      productIds: [b.id],
    });
    await expect(updateCollection('missing', {})).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
    });

    await deleteCollection(collection.id);
    expect(await getCollection(collection.id)).toBeNull();
    await expect(deleteCollection(collection.id)).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
    });
  });
});
