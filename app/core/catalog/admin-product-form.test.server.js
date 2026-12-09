import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Category,
  ProductCategory,
  ProductOption,
  ProductOptionValue,
  Slug,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow, insertVariant } from '#/test/helpers/rows.js';

await mockModule('#/core/catalog/index.server.js', {
  publishProduct: fn(),
  unpublishProduct: fn(),
});
await mockModule('#/core/inventory/locations/index.server.js', {
  setDefaultLocationQuantity: fn(),
});

const {
  createBlankProduct,
  parseVariantPriceFormData,
  persistAdminProduct,
  validatePrimarySlug,
} = await import('#/core/catalog/admin-product-form.server.js');
const { publishProduct } = await import('#/core/catalog/index.server.js');
const { setDefaultLocationQuantity } =
  await import('#/core/inventory/locations/index.server.js');

describe('parseVariantPriceFormData', () => {
  it('converts decimal inputs to cents per variant and currency', () => {
    const formData = new FormData();
    formData.set('price[v1][USD]', '19.99');
    formData.set('comparePrice[v1][USD]', '24.5');
    formData.set('price[v1][EUR]', '');

    expect(parseVariantPriceFormData(formData)).toEqual({
      v1: {
        USD: { priceCents: 1999, comparePriceCents: 2450 },
        EUR: { priceCents: 0 },
      },
    });
  });

  it('rounds zero-decimal currencies to whole units', () => {
    const formData = new FormData();
    formData.set('price[v1][JPY]', '1000.5');
    formData.set('comparePrice[v1][JPY]', '1200');

    expect(parseVariantPriceFormData(formData)).toEqual({
      v1: { JPY: { priceCents: 100100, comparePriceCents: 120000 } },
    });
  });

  it('ignores fields with malformed currency codes', () => {
    const formData = new FormData();
    formData.set('price[v1][usd]', '5');
    formData.set('price[v1][EURO]', '5');

    expect(parseVariantPriceFormData(formData)).toEqual({});
  });
});

describe('createBlankProduct', () => {
  beforeEach(resetDatabase);

  it('creates a product with one tracked default variant', async () => {
    const { id, defaultVariantId } = await createBlankProduct();

    const product = await db.query.product.findFirst({
      where: { id },
      with: { variants: true },
    });
    expect(product?.variants).toMatchObject([
      { id: defaultVariantId, inventoryTracked: true, position: 0 },
    ]);
  });
});

describe('validatePrimarySlug', () => {
  beforeEach(resetDatabase);

  /** @param {string} slug */
  function form(slug) {
    const formData = new FormData();
    formData.set('slug[en]', slug);
    return formData;
  }

  it('requires a well-formed, unused slug', async () => {
    await insertRow(Slug, {
      entityType: 'product',
      entityId: 'p1',
      locale: 'en',
      slug: 'taken',
    });

    expect(await validatePrimarySlug(form(''), 'en')).toEqual({
      error: 'URL slug is required.',
    });
    expect((await validatePrimarySlug(form('Bad Slug'), 'en')).error).toMatch(
      /lowercase/
    );
    expect(await validatePrimarySlug(form('taken'), 'en')).toEqual({
      error: 'Slug "taken" is already taken.',
    });
    expect(await validatePrimarySlug(form('free'), 'en')).toEqual({});
  });
});

describe('persistAdminProduct', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('saves translations, slugs, categories, options, variants and prices', async () => {
    const variant = await insertVariant({ sku: 'OLD' });
    const productId = variant.productId;
    const [keep, drop, add] = [
      await insertRow(Category, {}),
      await insertRow(Category, {}),
      await insertRow(Category, {}),
    ];
    await insertRow(ProductCategory, { productId, categoryId: keep.id });
    await insertRow(ProductCategory, { productId, categoryId: drop.id });
    const size = await insertRow(ProductOption, { productId, name: 'Size' });
    const small = await insertRow(ProductOptionValue, {
      optionId: size.id,
      value: 'S',
    });
    await insertRow(ProductOptionValue, { optionId: size.id, value: 'M' });
    const gone = await insertRow(ProductOption, { productId, name: 'Gone' });

    const formData = new FormData();
    formData.set('publishedAt', 'publish');
    formData.append('locales[]', 'en');
    formData.set('translation[en][title]', 'Shirt');
    formData.set('slug[en]', 'shirt');
    formData.append('categoryIds[]', add.id);
    formData.append('categoryIds[]', keep.id);
    formData.set(`option[${size.id}][name]`, 'Sizes');
    formData.set(`optionValueId[${size.id}][0]`, small.id);
    formData.set(`optionValue[${size.id}][0]`, 'Small');
    formData.set(`optionValue[${size.id}][1]`, 'Large');
    formData.set('option[new-1][name]', 'Color');
    formData.set('optionValue[new-1][0]', 'Red');
    formData.set(`variant[${variant.id}][sku]`, 'NEW');
    formData.set(`variant[${variant.id}][inventoryCount]`, '7');
    formData.set(`price[${variant.id}][USD]`, '19.99');

    await persistAdminProduct(productId, formData);

    expect(publishProduct).toHaveBeenCalledWith(productId);
    expect(setDefaultLocationQuantity).toHaveBeenCalledWith(variant.id, 7);
    const product = await db.query.product.findFirst({
      where: { id: productId },
      with: {
        categories: { orderBy: { position: 'asc' } },
        options: {
          orderBy: { name: 'asc' },
          with: { values: { orderBy: { position: 'asc' } } },
        },
        variants: { with: { prices: true } },
      },
    });
    expect(product?.categories.map((c) => c.categoryId)).toEqual([
      add.id,
      keep.id,
    ]);
    expect(
      product?.options.map((option) => [
        option.name,
        option.values.map((value) => value.value),
      ])
    ).toEqual([
      ['Color', ['Red']],
      ['Sizes', ['Small', 'Large']],
    ]);
    expect(product?.options.some((option) => option.id === gone.id)).toBe(
      false
    );
    expect(product?.variants[0]).toMatchObject({
      sku: 'NEW',
      prices: [{ currency: 'USD', priceCents: 1999, comparePriceCents: null }],
    });
    const title = await db.query.translation.findFirst({
      where: { entityId: productId, field: 'title' },
    });
    expect(title?.value).toBe('Shirt');
    const slug = await db.query.slug.findFirst({
      where: { entityId: productId },
    });
    expect(slug?.slug).toBe('shirt');
  });

  it('skips a slug another product uses and clears unselected categories', async () => {
    const variant = await insertVariant();
    const category = await insertRow(Category, {});
    await insertRow(ProductCategory, {
      productId: variant.productId,
      categoryId: category.id,
    });
    await insertRow(Slug, {
      entityType: 'product',
      entityId: 'other',
      locale: 'en',
      slug: 'taken',
    });
    const formData = new FormData();
    formData.append('locales[]', 'en');
    formData.set('slug[en]', 'taken');

    await persistAdminProduct(variant.productId, formData);

    expect(
      await db.query.slug.findFirst({ where: { entityId: variant.productId } })
    ).toBeUndefined();
    expect(await db.$count(ProductCategory)).toBe(0);
  });
});
