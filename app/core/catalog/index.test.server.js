// app/core/catalog/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { invalidateCachePrefix } from '#/utils/cache/index.server.js';
import {
  Category,
  Media,
  Product,
  ProductCategory,
  ProductMedia,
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
  default: { info: fn(), error: fn() },
});

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

await mockModule('#/core/storage/index.server.js', {
  uploadAndCreateMedia: fn(),
  deleteMedia: fn(),
});

const { queueEmit } = await import('#/core/events/job.server.js');
const { deleteMedia, uploadAndCreateMedia } =
  await import('#/core/storage/index.server.js');
const {
  resolveSlug,
  setSlug,
  setTranslation,
  getTranslations,
  listProducts,
  getProduct,
  getProductBySlug,
  createProduct,
  updateProduct,
  deleteProduct,
  publishProduct,
  unpublishProduct,
  attachMedia,
  reorderMedia,
  detachMedia,
  uploadProductMedia,
  listCategories,
  getCategory,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
} = await import('#/core/catalog/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  invalidateCachePrefix('catalog:');
  clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * @param {string} entityType
 * @param {string} entityId
 * @param {Record<string, string>} fields
 * @param {string} [locale]
 */
async function translate(entityType, entityId, fields, locale = 'en') {
  for (const [field, value] of Object.entries(fields)) {
    await insertRow(Translation, {
      entityType,
      entityId,
      locale,
      field,
      value,
    });
  }
}

/**
 * @param {string} entityType
 * @param {string} entityId
 * @param {string} slug
 * @param {string} [locale]
 */
function slugFor(entityType, entityId, slug, locale = 'en') {
  return insertRow(Slug, {
    entityType,
    entityId,
    locale,
    slug,
    canonical: true,
  });
}

/** @param {string} [storageKey] */
function insertMedia(storageKey = crypto.randomUUID()) {
  return insertRow(Media, {
    storageKey,
    url: `https://cdn.example.com/${storageKey}`,
    mimeType: 'image/jpeg',
  });
}

/** @param {string} productId */
async function mediaPositions(productId) {
  const rows = await db.query.productMedia.findMany({
    where: { productId },
    orderBy: { position: 'asc' },
  });
  return rows.map((row) => [row.mediaId, row.position]);
}

// ---------------------------------------------------------------------------
// Slugs and translations
// ---------------------------------------------------------------------------

describe('resolveSlug', () => {
  it('returns null when slug does not exist', async () => {
    expect(await resolveSlug('no-such-slug')).toBeNull();
  });

  it('returns entityType, entityId, locale when slug exists', async () => {
    await slugFor('product', 'prod_1', 'cool-shirt');

    expect(await resolveSlug('cool-shirt')).toEqual({
      entityType: 'product',
      entityId: 'prod_1',
      locale: 'en',
    });
  });
});

describe('setSlug', () => {
  it('keeps one canonical slug per (entityType, entityId, locale)', async () => {
    await setSlug('product', 'prod_1', 'en', 'old-slug');
    await setSlug('product', 'prod_1', 'en', 'new-slug');
    await setSlug('product', 'prod_1', 'de', 'neuer-slug');

    const rows = await db.query.slug.findMany({
      where: { entityId: 'prod_1' },
      orderBy: { locale: 'asc' },
    });
    expect(rows.map((row) => [row.locale, row.slug, row.canonical])).toEqual([
      ['de', 'neuer-slug', true],
      ['en', 'new-slug', true],
    ]);
  });

  it('throws when the slug belongs to a different entity', async () => {
    await slugFor('category', 'cat_99', 'new-slug');

    await expect(
      setSlug('product', 'prod_1', 'en', 'new-slug')
    ).rejects.toThrow('Slug already taken');
  });

  it('does not throw when the slug already belongs to the same entity', async () => {
    await slugFor('product', 'prod_1', 'new-slug');

    await expect(
      setSlug('product', 'prod_1', 'en', 'new-slug')
    ).resolves.toBeUndefined();
  });
});

describe('setTranslation / getTranslations', () => {
  it('stores and replaces one value per field', async () => {
    await setTranslation('product', 'prod_1', 'en', 'title', 'Cool Shirt');
    await setTranslation('product', 'prod_1', 'en', 'title', 'Cooler Shirt');
    await setTranslation('product', 'prod_1', 'en', 'description', 'Cool.');
    await setTranslation('product', 'prod_1', 'de', 'title', 'Hemd');

    expect(await getTranslations('product', 'prod_1', 'en')).toEqual({
      title: 'Cooler Shirt',
      description: 'Cool.',
    });
  });

  it('returns empty object when no translations exist', async () => {
    expect(await getTranslations('product', 'missing_id', 'fr')).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// listProducts
// ---------------------------------------------------------------------------

describe('listProducts', () => {
  it('filters by published state', async () => {
    const published = await insertProduct({ publishedAt: new Date() });
    const draft = await insertProduct();

    const onlyPublished = await listProducts({ published: true });
    const onlyDrafts = await listProducts({ published: false });

    expect(onlyPublished.products.map((p) => p.id)).toEqual([published.id]);
    expect(onlyPublished.total).toBe(1);
    expect(onlyDrafts.products.map((p) => p.id)).toEqual([draft.id]);
  });

  it('filters by category', async () => {
    const category = await insertRow(Category, {});
    const inCategory = await insertProduct();
    await insertProduct();
    await insertRow(ProductCategory, {
      productId: inCategory.id,
      categoryId: category.id,
    });

    const { products, total } = await listProducts({
      categoryId: category.id,
    });

    expect(products.map((p) => p.id)).toEqual([inCategory.id]);
    expect(total).toBe(1);
  });

  it('gives each product its own translations and canonical slug', async () => {
    const createdAt = new Date('2026-01-01');
    for (const id of ['c', 'a', 'b']) {
      await insertProduct({ id, createdAt });
    }
    for (const [entityId, locale, value] of [
      ['a', 'en', 'Hat'],
      ['a', 'de', 'Hut'],
      ['b', 'en', 'Sock'],
    ]) {
      await setTranslation('product', entityId, locale, 'title', value);
      await setSlug('product', entityId, locale, value.toLowerCase());
    }

    const { products } = await listProducts({ locale: 'en' });

    expect(
      products.map(({ id, title, slug }) => ({ id, title, slug }))
    ).toEqual([
      { id: 'a', title: 'Hat', slug: 'hat' },
      { id: 'b', title: 'Sock', slug: 'sock' },
      { id: 'c', title: undefined, slug: null },
    ]);
  });

  it('pages by position, newest first, with the first variant and media', async () => {
    const products = [];
    for (let position = 0; position < 3; position += 1) {
      products.push(await insertProduct({ position }));
    }
    const second = products[1];
    await insertVariant({ productId: second.id, position: 1, sku: 'B' });
    const first = await insertVariant({
      productId: second.id,
      position: 0,
      sku: 'A',
    });
    await insertRow(VariantPrice, {
      variantId: first.id,
      currency: 'USD',
      priceCents: 1000,
    });
    await insertRow(VariantPrice, {
      variantId: first.id,
      currency: 'EUR',
      priceCents: 900,
    });
    const media = await insertMedia();
    await insertRow(ProductMedia, {
      productId: second.id,
      mediaId: media.id,
    });

    const page = await listProducts({ page: 2, limit: 1, currency: 'EUR' });

    expect(page.total).toBe(3);
    expect(page.products.map((p) => p.id)).toEqual([second.id]);
    expect(page.products[0].variants).toHaveLength(1);
    expect(page.products[0].variants[0]).toMatchObject({
      sku: 'A',
      prices: [{ currency: 'EUR', priceCents: 900 }],
    });
    expect(page.products[0].media[0].media.id).toBe(media.id);
  });

  it('returns products with translations when locale is provided', async () => {
    const product = await insertProduct({ publishedAt: new Date() });
    await translate('product', product.id, { title: 'Localised Title' });
    await slugFor('product', product.id, 'localised-title');

    const { products } = await listProducts({ locale: 'en' });

    expect(products[0].title).toBe('Localised Title');
    expect(products[0].slug).toBe('localised-title');
  });
});

// ---------------------------------------------------------------------------
// Product CRUD
// ---------------------------------------------------------------------------

describe('publishProduct / unpublishProduct', () => {
  it('sets and clears publishedAt', async () => {
    const product = await insertProduct();

    expect((await publishProduct(product.id)).publishedAt).toBeInstanceOf(Date);
    expect((await unpublishProduct(product.id)).publishedAt).toBeNull();
  });

  it('fails for unknown products', async () => {
    await expect(publishProduct('missing')).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
  });
});

describe('createProduct', () => {
  it('creates a product, stores its title and emits product.created', async () => {
    const result = await createProduct({
      locale: 'en',
      title: 'New Shirt',
      description: 'Soft.',
      productType: 'physical',
    });

    expect(result.productType).toBe('physical');
    expect(await getTranslations('product', result.id, 'en')).toEqual({
      title: 'New Shirt',
      description: 'Soft.',
    });
    expect(queueEmit).toHaveBeenCalledWith('product.created', {
      productId: result.id,
    });
  });

  for (const [input] of [
    [{}],
    [{ locale: 'en' }],
    [{ title: 'New Shirt' }],
    [{ locale: 'en', title: '  ' }],
  ]) {
    it(`rejects ${JSON.stringify(input)} without creating a product`, async () => {
      await expect(createProduct(input)).rejects.toMatchObject({
        code: 'PRODUCT_INVALID',
        status: 400,
      });
      expect(await db.$count(Product)).toBe(0);
    });
  }

  it('throws when prices are passed (prices must be set per-variant)', async () => {
    await expect(
      createProduct({ prices: [{ currency: 'USD', priceCents: 1000 }] })
    ).rejects.toThrow(/prices must be set per-variant/);
  });
});

describe('updateProduct', () => {
  it('updates the title translation alone', async () => {
    const product = await insertProduct();

    const result = await updateProduct(product.id, {
      locale: 'en',
      title: 'Updated Shirt',
    });

    expect(result.id).toBe(product.id);
    expect(await getTranslations('product', product.id, 'en')).toEqual({
      title: 'Updated Shirt',
    });
    expect(queueEmit).toHaveBeenCalledWith('product.updated', {
      productId: product.id,
    });
  });

  it('updates fields without translations when no locale provided', async () => {
    const product = await insertProduct();

    const result = await updateProduct(product.id, {
      position: 2,
      title: 'Ignored',
    });

    expect(result.position).toBe(2);
    expect(await db.$count(Translation)).toBe(0);
  });

  it('fails for unknown products', async () => {
    await expect(
      updateProduct('missing', { position: 1 })
    ).rejects.toMatchObject({ code: 'DB_RECORD_NOT_FOUND' });
  });
});

describe('deleteProduct', () => {
  it('deletes the product and emits product.deleted', async () => {
    const product = await insertProduct();

    await deleteProduct(product.id);

    expect(await db.$count(Product)).toBe(0);
    expect(queueEmit).toHaveBeenCalledWith('product.deleted', {
      productId: product.id,
    });
  });

  it('fails for unknown products', async () => {
    await expect(deleteProduct('missing')).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
    expect(queueEmit).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

describe('attachMedia', () => {
  it('attaches media once, updating its position', async () => {
    const product = await insertProduct();
    const media = await insertMedia();

    await attachMedia(product.id, media.id, 2);
    await attachMedia(product.id, media.id, 5);

    expect(await mediaPositions(product.id)).toEqual([[media.id, 5]]);
  });
});

describe('reorderMedia', () => {
  it('sets each position from the given order', async () => {
    const product = await insertProduct();
    const [a, b, c] = [
      await insertMedia(),
      await insertMedia(),
      await insertMedia(),
    ];
    for (const media of [a, b, c]) await attachMedia(product.id, media.id);

    await reorderMedia(product.id, [c.id, a.id, b.id]);

    expect(await mediaPositions(product.id)).toEqual([
      [c.id, 0],
      [a.id, 1],
      [b.id, 2],
    ]);
  });

  it('changes nothing when a media item is not attached', async () => {
    const product = await insertProduct();
    const a = await insertMedia();
    await attachMedia(product.id, a.id, 3);

    await expect(
      reorderMedia(product.id, [a.id, 'missing'])
    ).rejects.toMatchObject({ code: 'DB_RECORD_NOT_FOUND' });
    expect(await mediaPositions(product.id)).toEqual([[a.id, 3]]);
  });
});

describe('detachMedia', () => {
  it('keeps media other products still use', async () => {
    const [first, second] = [await insertProduct(), await insertProduct()];
    const media = await insertMedia();
    await attachMedia(first.id, media.id);
    await attachMedia(second.id, media.id);

    await detachMedia(first.id, media.id);

    expect(await mediaPositions(first.id)).toEqual([]);
    expect(deleteMedia).not.toHaveBeenCalled();
  });

  it('deletes orphaned media from storage when no references remain', async () => {
    const product = await insertProduct();
    const media = await insertMedia();
    await attachMedia(product.id, media.id);

    await detachMedia(product.id, media.id);

    expect(deleteMedia).toHaveBeenCalledWith(media.id);
  });

  it('keeps media something else still shows', async () => {
    const product = await insertProduct();
    const media = await insertMedia();
    await attachMedia(product.id, media.id);
    deleteMedia.mockRejectedValueOnce(
      Object.assign(new Error('in use'), { code: 'MEDIA_IN_USE' })
    );

    await detachMedia(product.id, media.id);

    expect(await mediaPositions(product.id)).toEqual([]);
  });
});

describe('uploadProductMedia', () => {
  it('uploads media, attaches it, and uses the next position', async () => {
    const product = await insertProduct();
    const existing = await insertMedia();
    await attachMedia(product.id, existing.id, 2);
    const uploaded = await insertMedia();
    uploadAndCreateMedia.mockResolvedValue(uploaded);

    const file = { name: 'photo.jpg', type: 'image/jpeg' };
    const result = await uploadProductMedia(product.id, file);

    expect(uploadAndCreateMedia).toHaveBeenCalledWith(file);
    expect(result).toBe(uploaded);
    expect(await mediaPositions(product.id)).toEqual([
      [existing.id, 2],
      [uploaded.id, 3],
    ]);
  });

  it('uploads nothing for a product that does not exist', async () => {
    await expect(uploadProductMedia('missing', {})).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
    expect(uploadAndCreateMedia).not.toHaveBeenCalled();
  });

  it('removes the media again when it cannot be attached', async () => {
    const product = await insertProduct();
    uploadAndCreateMedia.mockResolvedValue({ id: 'no-such-media' });
    deleteMedia.mockResolvedValue(undefined);

    await expect(uploadProductMedia(product.id, {})).rejects.toThrow();
    expect(deleteMedia).toHaveBeenCalledWith('no-such-media');
  });
});

// ---------------------------------------------------------------------------
// getProduct / getProductBySlug
// ---------------------------------------------------------------------------

describe('getProduct', () => {
  it('returns null when product not found', async () => {
    expect(await getProduct('prod_missing')).toBeNull();
  });

  it('returns product with its relations when no locale provided', async () => {
    const product = await insertProduct();
    await insertVariant({ productId: product.id, position: 1, sku: 'B' });
    await insertVariant({ productId: product.id, position: 0, sku: 'A' });

    const result = await getProduct(product.id);

    expect(result).toMatchObject({
      id: product.id,
      media: [],
      categories: [],
      options: [],
    });
    expect(result.variants.map((v) => v.sku)).toEqual(['A', 'B']);
    expect(result.title).toBeUndefined();
  });

  it('merges translations when locale provided', async () => {
    const product = await insertProduct();
    await translate('product', product.id, { title: 'Product Title' });
    await slugFor('product', product.id, 'product-title');

    const result = await getProduct(product.id, { locale: 'en' });

    expect(result.title).toBe('Product Title');
    expect(result.slug).toBe('product-title');
  });

  it('localizes category titles and slugs when locale provided', async () => {
    const product = await insertProduct();
    const category = await insertRow(Category, {});
    await insertRow(ProductCategory, {
      productId: product.id,
      categoryId: category.id,
    });
    await translate('product', product.id, { title: 'Glazed bud vase' });
    await translate('category', category.id, { title: 'Ceramics' });
    await slugFor('category', category.id, 'ceramics');

    const result = await getProduct(product.id, { locale: 'en' });

    expect(result.title).toBe('Glazed bud vase');
    expect(result.categories[0].category).toMatchObject({
      id: category.id,
      title: 'Ceramics',
      slug: 'ceramics',
    });
  });
});

describe('getProductBySlug', () => {
  it('returns null when slug does not resolve', async () => {
    expect(await getProductBySlug('no-such-slug')).toBeNull();
  });

  it('returns null when slug resolves to a category, not a product', async () => {
    const category = await insertRow(Category, {});
    await slugFor('category', category.id, 'shoes');

    expect(await getProductBySlug('shoes')).toBeNull();
  });

  it('returns product when slug resolves to a product', async () => {
    const product = await insertProduct();
    await slugFor('product', product.id, 'cool-shirt');
    await translate('product', product.id, { title: 'Cool Shirt' });

    const result = await getProductBySlug('cool-shirt', { locale: 'en' });

    expect(result.id).toBe(product.id);
    expect(result.title).toBe('Cool Shirt');
  });
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

describe('listCategories', () => {
  it('returns root categories with their children by position', async () => {
    const second = await insertRow(Category, { position: 1 });
    const first = await insertRow(Category, { position: 0 });
    const childB = await insertRow(Category, {
      parentId: first.id,
      position: 1,
    });
    const childA = await insertRow(Category, {
      parentId: first.id,
      position: 0,
    });

    const categories = await listCategories();

    expect(categories.map((c) => c.id)).toEqual([first.id, second.id]);
    expect(categories[0].children.map((c) => c.id)).toEqual([
      childA.id,
      childB.id,
    ]);
  });

  it('merges translations and slugs when locale provided', async () => {
    const parent = await insertRow(Category, {});
    const child = await insertRow(Category, { parentId: parent.id });
    await translate('category', parent.id, { title: 'Clothing' });
    await translate('category', child.id, { title: 'Shirts' });
    await translate('category', child.id, { title: 'Hemden' }, 'de');
    await slugFor('category', parent.id, 'clothing');
    await slugFor('category', child.id, 'shirts');

    const [category] = await listCategories({ locale: 'en' });

    expect(category).toMatchObject({ title: 'Clothing', slug: 'clothing' });
    expect(category.children[0]).toMatchObject({
      title: 'Shirts',
      slug: 'shirts',
    });
  });
});

describe('getCategory / getCategoryBySlug', () => {
  it('returns null when category not found', async () => {
    expect(await getCategory('missing')).toBeNull();
    expect(await getCategoryBySlug('no-such-slug')).toBeNull();
  });

  it('returns category with children and products', async () => {
    const category = await insertRow(Category, {});
    await insertRow(Category, { parentId: category.id });
    const product = await insertProduct();
    await insertRow(ProductCategory, {
      productId: product.id,
      categoryId: category.id,
    });

    const result = await getCategory(category.id);

    expect(result.children).toHaveLength(1);
    expect(result.products[0].product.id).toBe(product.id);
  });

  it('resolves a category slug with translations, but not a product slug', async () => {
    const category = await insertRow(Category, {});
    await slugFor('category', category.id, 'shoes');
    await translate('category', category.id, { title: 'Shoes' });
    const product = await insertProduct();
    await slugFor('product', product.id, 'boot');

    const result = await getCategoryBySlug('shoes', { locale: 'en' });

    expect(result).toMatchObject({ id: category.id, title: 'Shoes' });
    expect(await getCategoryBySlug('boot')).toBeNull();
  });
});

describe('createCategory', () => {
  it('creates a category with title translation and slug', async () => {
    const category = await createCategory({
      locale: 'en',
      title: 'Electronics',
      slug: 'electronics',
      position: 3,
    });

    expect(category.position).toBe(3);
    expect(await getTranslations('category', category.id, 'en')).toEqual({
      title: 'Electronics',
    });
    expect(await resolveSlug('electronics')).toMatchObject({
      entityId: category.id,
    });
  });

  it('accepts name as an alias for title', async () => {
    const category = await createCategory({ locale: 'en', name: 'Gadgets' });

    expect(await getTranslations('category', category.id, 'en')).toEqual({
      title: 'Gadgets',
    });
  });

  it('creates a category without translation when no locale', async () => {
    await createCategory({ title: 'Ignored' });

    expect(await db.$count(Category)).toBe(1);
    expect(await db.$count(Translation)).toBe(0);
  });
});

describe('updateCategory', () => {
  it('updates the translation and slug when locale provided', async () => {
    const category = await insertRow(Category, {});

    await updateCategory(category.id, {
      locale: 'en',
      name: 'Updated Category',
      slug: 'new-slug',
    });

    expect(await getTranslations('category', category.id, 'en')).toEqual({
      title: 'Updated Category',
    });
    expect(await resolveSlug('new-slug')).toMatchObject({
      entityId: category.id,
    });
  });
});

describe('deleteCategory', () => {
  it('deletes the category', async () => {
    const category = await insertRow(Category, {});

    await deleteCategory(category.id);

    expect(await getCategory(category.id)).toBeNull();
    await expect(deleteCategory(category.id)).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
  });
});
