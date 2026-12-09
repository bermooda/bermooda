// Translation field helpers shared by catalog, content, and search.

import db from '#/libs/db/index.server.js';
import { Translation } from '#/libs/db/schema/index.server.js';

export function toTranslationMap(rows) {
  return Object.fromEntries(rows.map((r) => [r.field, r.value]));
}

export function withTranslations(base, translationMap) {
  return { ...base, ...translationMap };
}

export async function setTranslation(
  entityType,
  entityId,
  locale,
  field,
  value
) {
  await db
    .insert(Translation)
    .values({ entityType, entityId, locale, field, value })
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

export async function getTranslations(entityType, entityId, locale) {
  const rows = await db.query.translation.findMany({
    where: { entityType, entityId, locale },
  });
  return toTranslationMap(rows);
}

/**
 * Batch-load product title translations for CSV exports and reports.
 *
 * @param {string[]} productIds
 * @param {string} [locale='en']
 * @returns {Promise<Map<string, string>>}
 */
/**
 * Batch-load product slug values for storefront links and serializers.
 *
 * @param {string[]} productIds
 * @param {string} [locale='en']
 * @returns {Promise<Map<string, string>>}
 */
export async function loadProductSlugMap(productIds, locale = 'en') {
  const uniqueIds = [...new Set(productIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db.query.slug.findMany({
    where: {
      entityType: 'product',
      entityId: { in: uniqueIds },
      locale,
    },
    columns: { entityId: true, slug: true },
  });

  return new Map(rows.map((row) => [row.entityId, row.slug]));
}

export async function loadProductTitleMap(productIds, locale = 'en') {
  const uniqueIds = [...new Set(productIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db.query.translation.findMany({
    where: {
      entityType: 'product',
      entityId: { in: uniqueIds },
      locale,
      field: 'title',
    },
    columns: { entityId: true, value: true },
  });

  return new Map(rows.map((row) => [row.entityId, row.value]));
}

/**
 * Batch-load category title translations for reports and exports.
 *
 * @param {string[]} categoryIds
 * @param {string} [locale='en']
 * @returns {Promise<Map<string, string>>}
 */
export async function loadCategoryTitleMap(categoryIds, locale = 'en') {
  const uniqueIds = [...new Set(categoryIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db.query.translation.findMany({
    where: {
      entityType: 'category',
      entityId: { in: uniqueIds },
      locale,
      field: 'title',
    },
    columns: { entityId: true, value: true },
  });

  return new Map(rows.map((row) => [row.entityId, row.value]));
}

/**
 * Batch-load page title translations for admin lists and menus.
 *
 * @param {string[]} pageIds
 * @param {string} [locale='en']
 * @returns {Promise<Map<string, string>>}
 */
export async function loadPageTitleMap(pageIds, locale = 'en') {
  const uniqueIds = [...new Set(pageIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db.query.translation.findMany({
    where: {
      entityType: 'page',
      entityId: { in: uniqueIds },
      locale,
      field: 'title',
    },
    columns: { entityId: true, value: true },
  });

  return new Map(rows.map((row) => [row.entityId, row.value]));
}
