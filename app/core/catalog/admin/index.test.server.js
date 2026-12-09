import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    product: {
      count: fn(),
      findMany: fn(),
      findUniqueOrThrow: fn(),
    },
    category: {
      findMany: fn(),
      findFirst: fn(),
      findUnique: fn(),
      create: fn(),
      update: fn(),
      delete: fn(),
    },
    translation: {
      findMany: fn(),
      deleteMany: fn(),
    },
    slug: {
      findMany: fn(),
      deleteMany: fn(),
    },
    $transaction: fn((ops) => Promise.all(ops)),
  },
});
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

const { default: prisma } = await import('#/libs/prisma.server.js');
const {
  createCategoryFromAdminInput,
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
  beforeEach(() => {
    clearAllMocks();
    get.mockResolvedValue(['en']);
    loadCategoryTitleMap.mockResolvedValue(new Map());
    loadProductTitleMap.mockResolvedValue(new Map());
  });

  it('loadProductsAdminIndexData returns paginated rows', async () => {
    prisma.product.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    prisma.product.findMany.mockResolvedValue([
      {
        id: 'prod_1',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        variants: [{ id: 'var_1' }],
        categories: [{ categoryId: 'cat_1' }],
      },
    ]);
    loadProductTitleMap.mockResolvedValue(new Map([['prod_1', 'Shirt']]));
    loadCategoryTitleMap.mockResolvedValue(new Map([['cat_1', 'Apparel']]));
    prisma.slug.findMany.mockResolvedValue([
      { entityId: 'prod_1', slug: 'shirt' },
    ]);

    const result = await loadProductsAdminIndexData({ page: 1, limit: 20 });

    expectEqual(result.rows, [
      match.objectContaining({
        id: 'prod_1',
        title: 'Shirt',
        slug: 'shirt',
        variantCount: 1,
        categories: [{ id: 'cat_1', title: 'Apparel' }],
      }),
    ]);
    expect(result.total).toBe(1);
    expect(result.publishedCount).toBe(1);
    expect(result.draftCount).toBe(0);
  });

  it('loadCategoryAdminTreeData builds nested tree rows', async () => {
    prisma.category.findMany.mockResolvedValue([
      { id: 'cat_root', parentId: null, position: 0 },
      { id: 'cat_child', parentId: 'cat_root', position: 0 },
    ]);
    prisma.translation.findMany.mockResolvedValue([
      {
        entityId: 'cat_root',
        locale: 'en',
        field: 'title',
        value: 'Root',
      },
      {
        entityId: 'cat_child',
        locale: 'en',
        field: 'title',
        value: 'Child',
      },
    ]);
    prisma.slug.findMany.mockResolvedValue([]);

    const result = await loadCategoryAdminTreeData();

    expect(result.locales).toEqual(['en']);
    expect(result.tree).toHaveLength(2);
    expect(result.tree[0]).toMatchObject({
      id: 'cat_root',
      depth: 0,
      enTitle: 'Root',
      childCount: 1,
    });
    expect(result.tree[1]).toMatchObject({
      id: 'cat_child',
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

  it('createCategoryFromAdminInput creates category and translation', async () => {
    prisma.category.findFirst.mockResolvedValue({ position: 2 });
    prisma.category.create.mockResolvedValue({ id: 'cat_new' });

    await createCategoryFromAdminInput({
      title: 'Accessories',
      slugValue: 'accessories',
      parentId: null,
    });

    expect(prisma.category.create).toHaveBeenCalledWith({
      data: { parentId: null, position: 3 },
    });
    expect(setTranslation).toHaveBeenCalledWith(
      'category',
      'cat_new',
      'en',
      'title',
      'Accessories'
    );
    expect(setSlug).toHaveBeenCalledWith(
      'category',
      'cat_new',
      'en',
      'accessories'
    );
  });

  it('reorderCategory swaps sibling positions', async () => {
    prisma.category.findUnique.mockResolvedValue({
      id: 'cat_b',
      parentId: null,
      position: 1,
    });
    prisma.category.findMany.mockResolvedValue([
      { id: 'cat_a', position: 0 },
      { id: 'cat_b', position: 1 },
    ]);

    const result = await reorderCategory('cat_b', 'reorder-up');

    expect(result).toEqual({ moved: true });
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('setCategorySiblingOrder persists sibling positions', async () => {
    prisma.category.findMany.mockResolvedValue([
      { id: 'cat_b', position: 1 },
      { id: 'cat_a', position: 0 },
    ]);

    await setCategorySiblingOrder(null, ['cat_b', 'cat_a']);

    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
