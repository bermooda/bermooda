import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { isPostgres } from '#/libs/db/provider/index.server.js';
import {
  Category,
  ProductCategory,
  Slug,
  Translation,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/core/catalog/translations.server.js', {
  loadCategoryTitleMap: fn(),
  loadProductTitleMap: fn(),
  setTranslation: fn(),
});
await mockModule('#/core/settings/index.server.js', {
  get: fn(),
});
await mockModule('#/core/catalog/index.server.js', {
  setSlug: fn(),
});

const {
  createCategoryFromAdminInput,
  deleteCategoryRecursive,
  loadAdminProductEditorData,
  loadCategoryAdminTreeData,
  loadProductsAdminIndexData,
  parseCategoryCreateInput,
  reorderCategory,
  setCategorySiblingOrder,
} = await import('#/core/catalog/admin/index.server.js');
const { setSlug } = await import('#/core/catalog/index.server.js');
const { loadCategoryTitleMap, loadProductTitleMap, setTranslation } =
  await import('#/core/catalog/translations.server.js');
const { get } = await import('#/core/settings/index.server.js');

describe('catalog admin helpers', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    get.mockResolvedValue(['en']);
    loadCategoryTitleMap.mockResolvedValue(new Map());
    loadProductTitleMap.mockResolvedValue(new Map());
  });

  /** @param {string | null} [parentId] @param {number} [position] */
  function insertCategory(parentId = null, position = 0) {
    return insertRow(Category, { parentId, position });
  }

  /** @param {string | null} parentId */
  async function siblingOrder(parentId) {
    const rows = await db.query.category.findMany({
      where: parentId ? { parentId } : { parentId: { isNull: true } },
      orderBy: { position: 'asc' },
    });
    return rows.map((row) => row.id);
  }

  it('loadProductsAdminIndexData returns paginated rows', async () => {
    const product = await insertProduct({
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      position: 0,
    });
    await insertVariant({ productId: product.id });
    await insertProduct({ position: 1 });
    const category = await insertCategory();
    await insertRow(ProductCategory, {
      productId: product.id,
      categoryId: category.id,
    });
    await insertRow(Slug, {
      entityType: 'product',
      entityId: product.id,
      locale: 'en',
      slug: 'shirt',
    });
    loadProductTitleMap.mockResolvedValue(new Map([[product.id, 'Shirt']]));
    loadCategoryTitleMap.mockResolvedValue(new Map([[category.id, 'Apparel']]));

    const result = await loadProductsAdminIndexData({ page: 1, limit: 1 });

    expectEqual(result.rows, [
      match.objectContaining({
        id: product.id,
        title: 'Shirt',
        slug: 'shirt',
        published: true,
        variantCount: 1,
        categories: [{ id: category.id, title: 'Apparel' }],
      }),
    ]);
    expect(result.total).toBe(2);
    expect(result.publishedCount).toBe(1);
    expect(result.draftCount).toBe(1);
    expect(result.totalPages).toBe(2);

    const search = await loadProductsAdminIndexData({ q: 'shi' });
    expect(search.rows.map((row) => row.id)).toEqual([product.id]);
    expect(search.total).toBe(1);
    // As with Prisma's `contains`: case-sensitive on Postgres only.
    const upperCase = await loadProductsAdminIndexData({ q: 'SHI' });
    expect(upperCase.total).toBe(isPostgres() ? 0 : 1);
  });

  it('loadAdminProductEditorData maps the product, translations and slugs', async () => {
    const product = await insertProduct();
    await insertVariant({ productId: product.id, sku: 'S-1' });
    await insertRow(Translation, {
      entityType: 'product',
      entityId: product.id,
      locale: 'de',
      field: 'title',
      value: 'Hemd',
    });

    const data = await loadAdminProductEditorData(product.id);

    expect(data.product.variants[0]).toMatchObject({ sku: 'S-1', prices: {} });
    expect(data.translationMap).toEqual({ de: { title: 'Hemd' } });
    await expect(loadAdminProductEditorData('missing')).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
  });

  it('loadCategoryAdminTreeData builds nested tree rows', async () => {
    const root = await insertCategory();
    const child = await insertCategory(root.id);
    for (const [entityId, value] of [
      [root.id, 'Root'],
      [child.id, 'Child'],
    ]) {
      await insertRow(Translation, {
        entityType: 'category',
        entityId,
        locale: 'en',
        field: 'title',
        value,
      });
    }

    const result = await loadCategoryAdminTreeData();

    expect(result.locales).toEqual(['en']);
    expect(result.tree).toHaveLength(2);
    expect(result.tree[0]).toMatchObject({
      id: root.id,
      depth: 0,
      enTitle: 'Root',
      childCount: 1,
    });
    expect(result.tree[1]).toMatchObject({
      id: child.id,
      depth: 1,
      enTitle: 'Child',
    });
  });

  it('parseCategoryCreateInput validates required title', () => {
    const formData = new FormData();
    expect(parseCategoryCreateInput(formData)).toEqual({
      error: 'Name is required.',
    });
  });

  it('createCategoryFromAdminInput appends the category to its siblings', async () => {
    await insertCategory(null, 2);
    const parent = await insertCategory(null, 3);

    const category = await createCategoryFromAdminInput({
      title: 'Accessories',
      slugValue: 'accessories',
      parentId: null,
    });
    const child = await createCategoryFromAdminInput({
      title: 'Hats',
      slugValue: '',
      parentId: parent.id,
    });

    expect(category).toMatchObject({ parentId: null, position: 4 });
    expect(child).toMatchObject({ parentId: parent.id, position: 0 });
    expect(setTranslation).toHaveBeenCalledWith(
      'category',
      category.id,
      'en',
      'title',
      'Accessories'
    );
    expect(setSlug).toHaveBeenCalledWith(
      'category',
      category.id,
      'en',
      'accessories'
    );
  });

  it('reorderCategory swaps sibling positions', async () => {
    const a = await insertCategory(null, 0);
    const b = await insertCategory(null, 1);

    expect(await reorderCategory(b.id, 'reorder-up')).toEqual({ moved: true });
    expect(await siblingOrder(null)).toEqual([b.id, a.id]);
    expect(await reorderCategory(b.id, 'reorder-up')).toEqual({
      moved: false,
    });
    await expect(
      reorderCategory('missing', 'reorder-up')
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('setCategorySiblingOrder persists sibling positions', async () => {
    const parent = await insertCategory();
    const a = await insertCategory(parent.id, 0);
    const b = await insertCategory(parent.id, 1);

    await setCategorySiblingOrder(parent.id, [b.id, a.id]);

    expect(await siblingOrder(parent.id)).toEqual([b.id, a.id]);
    await expect(
      setCategorySiblingOrder(parent.id, [a.id])
    ).rejects.toMatchObject({ code: 'INVALID_ORDER' });
  });

  it('deleteCategoryRecursive deletes descendants and their translations and slugs', async () => {
    const root = await insertCategory();
    const child = await insertCategory(root.id);
    await insertCategory(child.id);
    const other = await insertCategory();
    await insertRow(Slug, {
      entityType: 'category',
      entityId: child.id,
      locale: 'en',
      slug: 'child',
    });

    await deleteCategoryRecursive(root.id);

    expect((await db.query.category.findMany()).map((c) => c.id)).toEqual([
      other.id,
    ]);
    expect(await db.$count(Slug)).toBe(0);
  });
});
