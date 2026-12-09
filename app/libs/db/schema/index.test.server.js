// Covers the column types against the test process's database: dates and
// booleans round-trip through queries and through relational (JSON) loads,
// and SQLite reads every date format Prisma wrote.
import { beforeEach, describe, it } from 'node:test';

import { eq, sql } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { isPostgres } from '#/libs/db/provider/index.server.js';
import { Product, ProductVariant } from '#/libs/db/schema/index.server.js';
import { parseSqliteDate } from '#/libs/db/schema/sqlite.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';

beforeEach(resetDatabase);

describe('schema columns', () => {
  it('fills ids and timestamps on insert and updatedAt on update', async () => {
    const [product] = await db.insert(Product).values({}).returning();
    expect(typeof product.id).toBe('string');
    expect(product.id.length > 10).toBe(true);
    expect(product.productType).toBe('physical');
    expect(product.createdAt instanceof Date).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 5));
    const [updated] = await db
      .update(Product)
      .set({ position: 3 })
      .where(eq(Product.id, product.id))
      .returning();
    expect(updated.updatedAt > product.updatedAt).toBe(true);
    expect(updated.createdAt.getTime()).toBe(product.createdAt.getTime());
  });

  it('round-trips dates and booleans, also through relations', async () => {
    const publishedAt = new Date('2026-03-04T05:06:07.089Z');
    const [product] = await db
      .insert(Product)
      .values({ publishedAt })
      .returning();
    await db
      .insert(ProductVariant)
      .values({ productId: product.id, inventoryTracked: false });

    const found = await db.query.product.findFirst({
      where: { id: product.id, publishedAt: { gte: publishedAt } },
      with: { variants: true },
    });
    expect(found?.publishedAt?.getTime()).toBe(publishedAt.getTime());
    expect(found?.variants[0].inventoryTracked).toBe(false);
    expect(found?.variants[0].createdAt instanceof Date).toBe(true);
  });

  it('takes ISO strings for dates, as Prisma did', async () => {
    const [product] = await db
      .insert(Product)
      .values({ publishedAt: /** @type {any} */ ('2026-03-04T05:06:07.089Z') })
      .returning();
    expect(product.publishedAt?.toISOString()).toBe('2026-03-04T05:06:07.089Z');

    const found = await db.query.product.findFirst({
      where: {
        id: product.id,
        publishedAt: { gte: new Date('2026-03-04T05:06:07.000Z') },
      },
    });
    expect(found?.id).toBe(product.id);
  });
});

describe('parseSqliteDate', () => {
  it('reads ISO text, epoch milliseconds and CURRENT_TIMESTAMP', () => {
    const expected = Date.UTC(2026, 0, 2, 3, 4, 5);
    expect(parseSqliteDate('2026-01-02T03:04:05.000+00:00').getTime()).toBe(
      expected
    );
    expect(parseSqliteDate(expected).getTime()).toBe(expected);
    expect(parseSqliteDate(String(expected)).getTime()).toBe(expected);
    expect(parseSqliteDate('2026-01-02 03:04:05').getTime()).toBe(expected);
  });

  it('stores ISO text with a +00:00 offset, as Prisma did', async () => {
    if (isPostgres()) return;
    await db
      .insert(Product)
      .values({ id: 'p1', publishedAt: new Date(Date.UTC(2026, 0, 2)) });
    const [row] = await db.all(
      sql`SELECT "publishedAt" FROM "Product" WHERE "id" = 'p1'`
    );
    expect(row).toEqual({ publishedAt: '2026-01-02T00:00:00.000+00:00' });
  });
});
