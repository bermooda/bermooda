// app/core/catalog/admin-product-form.server.js
// Shared admin product form persistence for create and edit routes.

import { and, eq, notInArray } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import {
  Product,
  ProductCategory,
  ProductOption,
  ProductOptionValue,
  ProductVariant,
  Slug,
  Translation,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';
import { updateById } from '#/libs/db/update/index.server.js';
import {
  publishProduct,
  unpublishProduct,
} from '#/core/catalog/index.server.js';
import {
  parseDecimalToCents,
  roundCentsToCurrency,
} from '#/core/currency/format.js';
import { setDefaultLocationQuantity } from '#/core/inventory/locations/index.server.js';
import { get, isValidCurrencyCode } from '#/core/settings/index.server.js';

/** Placeholder variant id used in the create-product form before persistence. */
export const NEW_VARIANT_ID = 'new-variant-0';

/**
 * Load shared editor context (locales, currencies, category list).
 */
export async function loadAdminProductEditorContext() {
  const [localesRaw, currenciesRaw, allCategories] = await Promise.all([
    get('locales'),
    get('currencies'),
    db.query.category.findMany({ orderBy: { position: 'asc' } }),
  ]);

  const locales = Array.isArray(localesRaw) ? localesRaw : ['en'];
  const currencies = Array.isArray(currenciesRaw) ? currenciesRaw : ['USD'];

  const catIds = allCategories.map((c) => c.id);
  const catTranslations =
    catIds.length > 0
      ? await db.query.translation.findMany({
          where: {
            entityType: 'category',
            entityId: { in: catIds },
            locale: 'en',
            field: 'title',
          },
        })
      : [];
  const catTitleMap = Object.fromEntries(
    catTranslations.map((t) => [t.entityId, t.value])
  );

  return {
    locales,
    currencies,
    allCategories: allCategories.map((c) => ({
      id: c.id,
      title: catTitleMap[c.id] ?? `(${c.id.slice(0, 6)})`,
    })),
  };
}

/**
 * Remap placeholder variant ids in form field names to persisted ids.
 *
 * @param {FormData} formData
 * @param {Record<string, string>} variantIdMap
 * @returns {FormData}
 */
function remapVariantIds(formData, variantIdMap) {
  if (Object.keys(variantIdMap).length === 0) return formData;

  const remapped = new FormData();
  for (const [key, value] of formData.entries()) {
    let nextKey = key;
    for (const [placeholder, persistedId] of Object.entries(variantIdMap)) {
      nextKey = nextKey.replaceAll(placeholder, persistedId);
    }
    remapped.append(nextKey, value);
  }
  return remapped;
}

/**
 * Parse `price[variantId][CUR]` / `comparePrice[variantId][CUR]` decimal
 * inputs into stored cents, rounded to what each currency can represent
 * (¥10.50 → ¥11). Fields with a malformed currency code are ignored.
 *
 * @param {FormData} data
 * @returns {Record<string, Record<string, { priceCents?: number, comparePriceCents?: number|null }>>}
 */
export function parseVariantPriceFormData(data) {
  const priceKeys = [...data.keys()].filter((k) => k.startsWith('price['));
  const comparePriceKeys = [...data.keys()].filter((k) =>
    k.startsWith('comparePrice[')
  );

  const priceDataMap = {};
  for (const key of priceKeys) {
    const match = key.match(/^price\[([^\]]+)\]\[([^\]]+)\]$/);
    if (!match) continue;
    const [, varId, currency] = match;
    if (!isValidCurrencyCode(currency)) continue;
    if (!priceDataMap[varId]) priceDataMap[varId] = {};
    if (!priceDataMap[varId][currency]) priceDataMap[varId][currency] = {};
    const cents = parseDecimalToCents(data.get(key));
    priceDataMap[varId][currency].priceCents =
      cents === null ? 0 : roundCentsToCurrency(cents, currency);
  }
  for (const key of comparePriceKeys) {
    const match = key.match(/^comparePrice\[([^\]]+)\]\[([^\]]+)\]$/);
    if (!match) continue;
    const [, varId, currency] = match;
    if (!isValidCurrencyCode(currency)) continue;
    if (!priceDataMap[varId]) priceDataMap[varId] = {};
    if (!priceDataMap[varId][currency]) priceDataMap[varId][currency] = {};
    const cents = parseDecimalToCents(data.get(key));
    priceDataMap[varId][currency].comparePriceCents =
      cents === null ? null : roundCentsToCurrency(cents, currency);
  }

  return priceDataMap;
}

/**
 * Persist admin product form fields (translations, slugs, categories, options, variants).
 *
 * @param {string} productId
 * @param {FormData} formData
 * @param {{ variantIdMap?: Record<string, string> }} [options]
 */
export async function persistAdminProduct(productId, formData, options = {}) {
  const data = remapVariantIds(formData, options.variantIdMap ?? {});

  const locales = data.getAll('locales[]');

  const publish = data.get('publishedAt');
  if (publish === 'publish') {
    await publishProduct(productId);
  } else if (publish === 'unpublish') {
    await unpublishProduct(productId);
  }

  for (const locale of locales) {
    const fields = ['title', 'description', 'seoTitle', 'seoDescription'];
    for (const field of fields) {
      const value = data.get(`translation[${locale}][${field}]`) ?? '';
      await db
        .insert(Translation)
        .values({
          entityType: 'product',
          entityId: productId,
          locale,
          field,
          value,
        })
        .onConflictDoUpdate({
          target: [
            Translation.entityType,
            Translation.entityId,
            Translation.locale,
            Translation.field,
          ],
          set: { value },
        });
    }

    const slugValue = data.get(`slug[${locale}]`)?.toString().trim();
    if (slugValue) {
      try {
        await db
          .insert(Slug)
          .values({
            entityType: 'product',
            entityId: productId,
            locale,
            slug: slugValue,
          })
          .onConflictDoUpdate({
            target: [Slug.entityType, Slug.entityId, Slug.locale],
            set: { slug: slugValue },
          });
      } catch {
        // Slug collision — skip silently (unique constraint)
      }
    }
  }

  const selectedCatIds = data.getAll('categoryIds[]');
  await db
    .delete(ProductCategory)
    .where(
      and(
        eq(ProductCategory.productId, productId),
        notInArray(ProductCategory.categoryId, selectedCatIds)
      )
    );
  for (let i = 0; i < selectedCatIds.length; i++) {
    await db
      .insert(ProductCategory)
      .values({ productId, categoryId: selectedCatIds[i], position: i })
      .onConflictDoUpdate({
        target: [ProductCategory.productId, ProductCategory.categoryId],
        set: { position: i },
      });
  }

  const submittedOptionKeys = [...data.keys()].filter((k) =>
    k.startsWith('option[')
  );
  const optionDataMap = {};
  for (const key of submittedOptionKeys) {
    const match = key.match(/^option\[([^\]]+)\]\[([^\]]+)\]$/);
    if (!match) continue;
    const [, optId, field] = match;
    if (!optionDataMap[optId]) optionDataMap[optId] = { values: [] };
    optionDataMap[optId][field] = data.get(key);
  }

  const optionValueKeys = [...data.keys()].filter((k) =>
    k.startsWith('optionValue[')
  );
  for (const key of optionValueKeys) {
    const match = key.match(/^optionValue\[([^\]]+)\]\[(\d+)\]$/);
    if (!match) continue;
    const [, optId, idxStr] = match;
    const idx = parseInt(idxStr, 10);
    if (!optionDataMap[optId]) optionDataMap[optId] = { values: [] };
    if (!optionDataMap[optId].values[idx]) {
      optionDataMap[optId].values[idx] = {};
    }
    optionDataMap[optId].values[idx].value = data.get(key);
  }

  const optionValueIdKeys = [...data.keys()].filter((k) =>
    k.startsWith('optionValueId[')
  );
  for (const key of optionValueIdKeys) {
    const match = key.match(/^optionValueId\[([^\]]+)\]\[(\d+)\]$/);
    if (!match) continue;
    const [, optId, idxStr] = match;
    const idx = parseInt(idxStr, 10);
    if (!optionDataMap[optId]) optionDataMap[optId] = { values: [] };
    if (!optionDataMap[optId].values[idx]) {
      optionDataMap[optId].values[idx] = {};
    }
    optionDataMap[optId].values[idx].id = data.get(key);
  }

  const submittedOptionIds = Object.keys(optionDataMap);
  const persistedOptionIds = submittedOptionIds.filter(
    (x) => !x.startsWith('new-')
  );
  await db
    .delete(ProductOption)
    .where(
      and(
        eq(ProductOption.productId, productId),
        notInArray(ProductOption.id, persistedOptionIds)
      )
    );

  for (const [optId, optData] of Object.entries(optionDataMap)) {
    const name = optData.name ?? '';
    let dbOptionId;

    if (optId.startsWith('new-')) {
      const [created] = await db
        .insert(ProductOption)
        .values({ productId, name, position: 0 })
        .returning();
      dbOptionId = created.id;
    } else {
      await updateById(ProductOption, optId, { name });
      dbOptionId = optId;
    }

    const submittedValueIds = (optData.values ?? [])
      .map((v) => v?.id)
      .filter((v) => v && !v.startsWith('new-'));

    await db
      .delete(ProductOptionValue)
      .where(
        and(
          eq(ProductOptionValue.optionId, dbOptionId),
          notInArray(ProductOptionValue.id, submittedValueIds)
        )
      );

    for (let vi = 0; vi < (optData.values ?? []).length; vi++) {
      const valData = optData.values[vi];
      if (!valData?.value) continue;
      const valId = valData.id;

      if (!valId || valId.startsWith('new-')) {
        await db
          .insert(ProductOptionValue)
          .values({ optionId: dbOptionId, value: valData.value, position: vi });
      } else {
        await updateById(ProductOptionValue, valId, {
          value: valData.value,
          position: vi,
        });
      }
    }
  }

  const variantKeys = [...data.keys()].filter((k) => k.startsWith('variant['));
  const variantDataMap = {};
  for (const key of variantKeys) {
    const match = key.match(/^variant\[([^\]]+)\]\[([^\]]+)\]$/);
    if (!match) continue;
    const [, varId, field] = match;
    if (!variantDataMap[varId]) variantDataMap[varId] = {};
    variantDataMap[varId][field] = data.get(key);
  }

  const priceDataMap = parseVariantPriceFormData(data);

  for (const [varId, varData] of Object.entries(variantDataMap)) {
    const sku = varData.sku ?? null;
    const inventoryCount = parseInt(varData.inventoryCount ?? '0', 10);

    await updateById(ProductVariant, varId, { sku: sku || null });

    await setDefaultLocationQuantity(varId, inventoryCount);

    for (const [currency, priceData] of Object.entries(
      priceDataMap[varId] ?? {}
    )) {
      const price = {
        priceCents: priceData.priceCents ?? 0,
        comparePriceCents: priceData.comparePriceCents ?? null,
      };
      await db
        .insert(VariantPrice)
        .values({ variantId: varId, currency, ...price })
        .onConflictDoUpdate({
          target: [VariantPrice.variantId, VariantPrice.currency],
          set: price,
        });
    }
  }
}

/**
 * Validate slug format and uniqueness for the primary locale on create.
 *
 * @param {FormData} formData
 * @param {string} primaryLocale
 * @returns {{ error?: string }}
 */
export async function validatePrimarySlug(formData, primaryLocale) {
  const slug = formData.get(`slug[${primaryLocale}]`)?.toString().trim();

  if (!slug) {
    return { error: 'URL slug is required.' };
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return {
      error:
        'Slug must be lowercase letters, numbers and hyphens only (no spaces).',
    };
  }

  const existing = await db.query.slug.findFirst({ where: { slug } });
  if (existing) {
    return { error: `Slug "${slug}" is already taken.` };
  }

  return {};
}

/**
 * Create a blank product with a default variant.
 *
 * @returns {Promise<{ id: string, defaultVariantId: string }>}
 */
export async function createBlankProduct() {
  return db.transaction(async (tx) => {
    const [product] = await tx.insert(Product).values({}).returning();
    const [variant] = await tx
      .insert(ProductVariant)
      .values({
        productId: product.id,
        inventoryCount: 0,
        inventoryTracked: true,
        position: 0,
      })
      .returning();

    return { id: product.id, defaultVariantId: variant.id };
  });
}
