/**
 * Shared seed helpers.
 */

import { Setting, Slug, Translation } from '#/libs/db/schema/index.server.js';

import { upsert } from './rows.js';

export const PRICE_CURRENCIES = [
  { currency: 'USD', priceCents: 2999 },
  { currency: 'EUR', priceCents: 2799 },
  { currency: 'AUD', priceCents: 4499 },
];

export const DEMO_ADDRESS = {
  firstName: 'Alex',
  lastName: 'Rivera',
  line1: '123 Market Street',
  line2: 'Suite 4',
  city: 'San Francisco',
  state: 'CA',
  postalCode: '94105',
  country: 'US',
  phone: '+1-415-555-0100',
};

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {string} key
 * @param {unknown} value
 */
export async function upsertSetting(db, key, value) {
  const serialized = JSON.stringify(value);
  await upsert(db, Setting, {
    where: { key },
    create: { key, value: serialized },
    update: { value: serialized },
  });
}

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {string} entityType
 * @param {string} entityId
 * @param {string} slug
 * @param {string} [locale]
 */
export async function upsertSlug(
  db,
  entityType,
  entityId,
  slug,
  locale = 'en'
) {
  await upsert(db, Slug, {
    where: {
      entityType_entityId_locale: {
        entityType,
        entityId,
        locale,
      },
    },
    create: {
      entityType,
      entityId,
      locale,
      slug,
      canonical: true,
    },
    update: { slug },
  });
}

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {string} entityType
 * @param {string} entityId
 * @param {string} field
 * @param {string} value
 * @param {string} [locale]
 */
export async function upsertTranslation(
  db,
  entityType,
  entityId,
  field,
  value,
  locale = 'en'
) {
  await upsert(db, Translation, {
    where: {
      entityType_entityId_locale_field: {
        entityType,
        entityId,
        locale,
        field,
      },
    },
    create: {
      entityType,
      entityId,
      locale,
      field,
      value,
    },
    update: { value },
  });
}

/**
 * @param {number} daysAgo
 * @returns {Date}
 */
export function daysAgo(daysAgoCount) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgoCount);
  return d;
}

/**
 * @param {Partial<typeof DEMO_ADDRESS>} [overrides]
 * @returns {string}
 */
export function addressJson(overrides = {}) {
  return JSON.stringify({ ...DEMO_ADDRESS, ...overrides });
}
