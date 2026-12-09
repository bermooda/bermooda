// app/core/collections/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    translation: {
      findMany: fn(),
    },
    collection: {
      findMany: fn(),
      count: fn(),
    },
  },
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { containsFilter } =
  await import('#/libs/prisma/filters/index.server.js');
const {
  buildCollectionSearchWhere,
  parseCreateCollectionInput,
  parseUpdateCollectionInput,
} = await import('#/core/collections/index.server.js');

describe('collections helpers', () => {
  beforeEach(() => {
    clearAllMocks();
  });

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
      expect(prisma.translation.findMany).not.toHaveBeenCalled();
    });

    it('searches handle and translated titles', async () => {
      prisma.translation.findMany.mockResolvedValue([{ entityId: 'col-1' }]);

      expect(await buildCollectionSearchWhere('summer')).toEqual({
        OR: [{ handle: containsFilter('summer') }, { id: { in: ['col-1'] } }],
      });

      expect(prisma.translation.findMany).toHaveBeenCalledWith({
        where: {
          entityType: 'collection',
          field: 'title',
          value: containsFilter('summer'),
        },
        select: { entityId: true },
      });
    });
  });
});
