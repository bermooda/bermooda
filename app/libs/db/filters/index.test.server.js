import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  containsFilter,
  inListCondition,
  equalsFilter,
  whereOf,
} from '#/libs/db/filters/index.server.js';
import { isPostgres } from '#/libs/db/provider/index.server.js';
import { Product, ProductVariant } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';

describe('text filters', () => {
  const originalProvider = process.env.DATABASE_PROVIDER;

  afterEach(() => {
    process.env.DATABASE_PROVIDER = originalProvider;
  });

  it('uses LIKE on sqlite', () => {
    process.env.DATABASE_PROVIDER = 'sqlite';
    expect(containsFilter('Summer')).toEqual({ like: '%Summer%' });
    expect(equalsFilter('SAVE10')).toEqual({ eq: 'SAVE10' });
  });

  it('uses ILIKE on postgres', () => {
    process.env.DATABASE_PROVIDER = 'postgresql';
    expect(containsFilter('Summer')).toEqual({ ilike: '%Summer%' });
    expect(equalsFilter('SAVE10')).toEqual({ ilike: 'SAVE10' });
  });

  it('leaves % and _ as wildcards, as Prisma did', () => {
    process.env.DATABASE_PROVIDER = 'postgresql';
    expect(containsFilter('50%_off')).toEqual({ ilike: '%50%_off%' });
    process.env.DATABASE_PROVIDER = 'sqlite';
    expect(containsFilter('50%_off')).toEqual({ like: '%50%_off%' });
  });
});

describe('whereOf', () => {
  it('drops undefined parts and turns null into isNull', () => {
    expect(
      whereOf({
        id: undefined,
        publishedAt: null,
        position: { gt: 1, lt: undefined },
        variants: { sku: undefined },
        OR: [{ id: 'a' }, undefined],
        AND: [{ id: undefined }],
      })
    ).toEqual({
      publishedAt: { isNull: true },
      position: { gt: 1 },
      OR: [{ id: 'a' }],
    });
  });

  it('drops an OR when one of its parts matches everything', () => {
    expect(whereOf({ OR: [{ id: undefined }, { id: 'a' }] })).toEqual({});
  });

  it('keeps operator values, arrays and dates as they are', () => {
    const date = new Date();
    expect(
      whereOf({ id: { in: ['a'] }, createdAt: { gte: date }, NOT: {} })
    ).toEqual({ id: { in: ['a'] }, createdAt: { gte: date }, NOT: {} });
  });
});

describe('filters against the database', () => {
  beforeEach(resetDatabase);

  it('matches case-insensitively, through relations', async () => {
    await db.insert(Product).values([{ id: 'p1' }, { id: 'p2' }]);
    await db.insert(ProductVariant).values([
      { id: 'v1', productId: 'p1', sku: 'Summer-Hat' },
      { id: 'v2', productId: 'p2', sku: 'WINTER' },
    ]);
    const found = await db.query.product.findMany({
      where: whereOf({
        variants: { sku: containsFilter('summer') },
        publishedAt: null,
      }),
      columns: { id: true },
    });
    expect(found).toEqual([{ id: 'p1' }]);
    const exact = await db.query.productVariant.findMany({
      where: { sku: equalsFilter('WINTER') },
      columns: { id: true },
    });
    expect(exact).toEqual([{ id: 'v2' }]);
    if (isPostgres()) {
      const insensitive = await db.query.productVariant.findMany({
        where: { sku: equalsFilter('winter') },
        columns: { id: true },
      });
      expect(insensitive).toEqual([{ id: 'v2' }]);
    }
  });

  it('matches a list of any length, values taken literally', async () => {
    const ids = ['p1', `it's "quoted", [é]`, 'p3'];
    await db.insert(Product).values(ids.map((id) => ({ id })));
    const idsIn = async (values) => {
      const rows = await db
        .select({ id: Product.id })
        .from(Product)
        .where(inListCondition(Product.id, values))
        .orderBy(Product.id);
      return rows.map((row) => row.id);
    };

    const missing = Array.from({ length: 70_000 }, (_, i) => `missing-${i}`);
    expect(await idsIn([...missing, ids[1], ids[2]])).toEqual([ids[1], 'p3']);
    expect(await idsIn([])).toEqual([]);
  });
});
