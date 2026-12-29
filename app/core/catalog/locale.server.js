// Canonical slug lookup and localized entity hydration.

import { inListCondition } from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  getTranslations,
  toTranslationMap,
  withTranslations,
} from '#/core/catalog/translations.server.js';

export async function fetchCanonicalSlug(entityType, entityId, locale) {
  const slugRow = await db.query.slug.findFirst({
    where: { entityType, entityId, locale, canonical: true },
  });
  return slugRow?.slug ?? null;
}

/**
 * Merge locale translations and canonical slug onto a base entity record.
 */
export async function localizeEntity(entityType, entityId, locale, base) {
  const [translations, slug] = await Promise.all([
    getTranslations(entityType, entityId, locale),
    fetchCanonicalSlug(entityType, entityId, locale),
  ]);
  return withTranslations({ ...base, slug }, translations);
}

/**
 * `localizeEntity` for a list, in two queries whatever its length.
 *
 * @template {{ id: string }} T
 * @param {string} entityType
 * @param {T[]} entities
 * @param {string} locale
 */
export async function localizeEntities(entityType, entities, locale) {
  if (entities.length === 0) return [];
  const ids = entities.map((entity) => entity.id);
  const [translations, slugs] = await Promise.all([
    db.query.translation.findMany({
      where: {
        entityType,
        locale,
        RAW: (table) => inListCondition(table.entityId, ids),
      },
    }),
    db.query.slug.findMany({
      where: {
        entityType,
        locale,
        canonical: true,
        RAW: (table) => inListCondition(table.entityId, ids),
      },
      columns: { entityId: true, slug: true },
    }),
  ]);
  const translationsById = Map.groupBy(translations, (row) => row.entityId);
  const slugById = new Map(slugs.map((row) => [row.entityId, row.slug]));
  return entities.map((entity) =>
    withTranslations(
      { ...entity, slug: slugById.get(entity.id) ?? null },
      toTranslationMap(translationsById.get(entity.id) ?? [])
    )
  );
}
