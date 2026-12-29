// app/core/search/index.server.js
// Search provider registry + built-in database provider (W1).
//
// Provider interface:
//   provider.search({ query, filters, sort, page, limit, locale, currency })
//   → Promise<{ products: Array, total: number, facets: Object }>
//
// filters shape:
//   {
//     categoryId?: string,
//     productIds?: string[], // scope results to these product IDs
//     channelId?: string,    // sales channel publish filter + price overrides
//     priceMin?: number,   // cents
//     priceMax?: number,   // cents
//     inStock?: boolean,
//     attributes?: Record<string, string[]>  // { "Color": ["Red", "Blue"] }
//   }
//
// sort: 'relevance' | 'newest' | 'price_asc' | 'price_desc'. Price sorting uses
// the price a listing shows: the first variant's, in the currency, with the
// channel's override. Products without one come last. The price filter and the
// price facet use the same prices, of every variant.
//
// facets shape:
//   {
//     categories: { id, name, count }[],
//     price: { min, max },           // cents
//     attributes: { name, values: { value, count }[] }[],
//     availability: { inStock, total }
//   }

import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  lte,
  max,
  min,
  or,
  sql,
} from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import { whereSql } from '#/libs/db/count/index.server.js';
import {
  containsCondition,
  inListCondition,
} from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  ChannelPriceOverride,
  Product,
  ProductAttribute,
  ProductAttributeValue,
  ProductCategory,
  ProductVariant,
  Translation,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';
import { localizeEntities } from '#/core/catalog/locale.server.js';
import { loadCategoryTitleMap } from '#/core/catalog/translations.server.js';
import { VARIANT_ORDER } from '#/core/catalog/variant-order.js';
import {
  applyChannelPricesToProducts,
  buildChannelPublishedWhere,
} from '#/core/channels/index.server.js';

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** @type {Map<string, Object>} */
const _registry = new Map();
let _defaultProviderId = null;

/**
 * Register a search provider under the given id. The first registered provider
 * becomes the default unless `isDefault: false` is explicitly passed.
 *
 * @param {string} id
 * @param {Object} provider
 * @param {{ isDefault?: boolean }} [options]
 */
export function registerProvider(id, provider, { isDefault = false } = {}) {
  if (!id || typeof id !== 'string') {
    throw new Error('Provider id must be a non-empty string');
  }
  if (!provider || typeof provider !== 'object') {
    throw new Error('Provider must be an object');
  }
  _registry.set(id, provider);
  if (isDefault || _defaultProviderId === null) {
    _defaultProviderId = id;
  }
}

/**
 * Remove a registered search provider by id.
 *
 * @param {string} id
 */
export function unregisterProvider(id) {
  if (!_registry.has(id)) return;

  _registry.delete(id);
  if (_defaultProviderId === id) {
    _defaultProviderId = _registry.keys().next().value ?? null;
  }
}

/**
 * Get a registered search provider by id. Throws if not found.
 *
 * @param {string} id
 * @returns {Object}
 */
export function getProvider(id) {
  const provider = _registry.get(id);
  if (!provider) {
    throw new Error(`Search provider "${id}" is not registered`);
  }
  return provider;
}

/**
 * Override the active default search provider.
 *
 * @param {string} id
 */
export function setDefaultProvider(id) {
  if (!_registry.has(id)) {
    throw new Error(`Search provider "${id}" is not registered`);
  }
  _defaultProviderId = id;
}

/**
 * Return the current default provider id, or null when none is set.
 *
 * @returns {string | null}
 */
export function getDefaultProviderId() {
  return _defaultProviderId;
}

// ---------------------------------------------------------------------------
// search — public entry points
// ---------------------------------------------------------------------------

/**
 * Search products using the registered default provider.
 *
 * @param {Object} params
 * @returns {Promise<{ products: Array, total: number, facets: Object }>}
 */
export function search(params) {
  if (!_defaultProviderId) {
    throw new Error('No search provider registered');
  }
  return getProvider(_defaultProviderId).search(params);
}

// ---------------------------------------------------------------------------
// Built-in database provider: queries
// ---------------------------------------------------------------------------

/**
 * A query over product variants and their prices as shoppers see them: in
 * `currency`, with the channel's override instead of the variant's own price
 * (as `applyChannelPricesToProducts` shows it). Without a currency, every
 * price of the variant, and no overrides.
 *
 * @param {{ currency?: string, channelId?: string }} params
 * @param {(price: import('drizzle-orm').SQL) => Record<string, any>} select
 */
function variantPriceQuery({ currency, channelId }, select) {
  if (!currency || !channelId) {
    return db
      .select(select(sql`${VariantPrice.priceCents}`))
      .from(ProductVariant)
      .leftJoin(
        VariantPrice,
        and(
          eq(VariantPrice.variantId, ProductVariant.id),
          currency ? eq(VariantPrice.currency, currency) : undefined
        )
      );
  }
  return db
    .select(
      select(
        sql`coalesce(${ChannelPriceOverride.priceCents}, ${VariantPrice.priceCents})`
      )
    )
    .from(ProductVariant)
    .leftJoin(
      VariantPrice,
      and(
        eq(VariantPrice.variantId, ProductVariant.id),
        eq(VariantPrice.currency, currency)
      )
    )
    .leftJoin(
      ChannelPriceOverride,
      and(
        eq(ChannelPriceOverride.variantId, ProductVariant.id),
        eq(ChannelPriceOverride.channelId, channelId),
        eq(ChannelPriceOverride.currency, currency)
      )
    );
}

/** The ids of products with a variant that can be bought now. */
function inStockProductIds() {
  return db
    .select({ id: ProductVariant.productId })
    .from(ProductVariant)
    .where(
      or(
        eq(ProductVariant.inventoryTracked, false),
        gt(ProductVariant.inventoryCount, 0)
      )
    );
}

/**
 * The SQL condition on `Product` for a search. Every filter is a subquery, so
 * no list of matching ids travels between the database and the app.
 *
 * @param {{ query?: string, filters: Record<string, any>, locale?: string, currency?: string }} params
 */
function matchCondition({ query, filters, locale, currency }) {
  const {
    categoryId,
    productIds,
    channelId,
    priceMin,
    priceMax,
    inStock,
    attributes,
  } = filters;
  const conditions = [
    isNotNull(Product.publishedAt),
    whereSql('product', buildChannelPublishedWhere(channelId)),
  ];

  // Any translated field (title, description, …) or a SKU.
  const text = query?.trim();
  if (text) {
    conditions.push(
      or(
        inArray(
          Product.id,
          db
            .select({ id: Translation.entityId })
            .from(Translation)
            .where(
              and(
                eq(Translation.entityType, 'product'),
                locale ? eq(Translation.locale, locale) : undefined,
                containsCondition(Translation.value, text)
              )
            )
        ),
        inArray(
          Product.id,
          db
            .select({ id: ProductVariant.productId })
            .from(ProductVariant)
            .where(containsCondition(ProductVariant.sku, text))
        )
      )
    );
  }

  if (priceMin != null || priceMax != null) {
    /** @type {any} */
    let price;
    const priced = variantPriceQuery({ currency, channelId }, (shown) => {
      price = shown;
      return { id: ProductVariant.id };
    });
    conditions.push(
      exists(
        priced.where(
          and(
            eq(ProductVariant.productId, Product.id),
            priceMin != null ? gte(price, priceMin) : undefined,
            priceMax != null ? lte(price, priceMax) : undefined
          )
        )
      )
    );
  }

  if (Array.isArray(productIds)) {
    conditions.push(inListCondition(Product.id, productIds));
  }

  if (categoryId) {
    conditions.push(
      inArray(
        Product.id,
        db
          .select({ id: ProductCategory.productId })
          .from(ProductCategory)
          .where(eq(ProductCategory.categoryId, categoryId))
      )
    );
  }

  if (inStock === true) {
    conditions.push(inArray(Product.id, inStockProductIds()));
  }

  for (const [name, values] of Object.entries(attributes ?? {})) {
    if (!Array.isArray(values) || values.length === 0) continue;
    conditions.push(
      inArray(
        Product.id,
        db
          .select({ id: ProductAttribute.productId })
          .from(ProductAttribute)
          .innerJoin(
            ProductAttributeValue,
            eq(ProductAttributeValue.attributeId, ProductAttribute.id)
          )
          .where(
            and(
              eq(ProductAttribute.name, name),
              inArray(ProductAttributeValue.value, values)
            )
          )
      )
    );
  }

  return and(...conditions);
}

/**
 * The order of a listing. It always ends in the unique id: rows that compare
 * equal would otherwise move between pages.
 *
 * @param {{ sort: string, currency?: string, channelId?: string }} params
 */
function listingOrder({ sort, currency, channelId }) {
  if (sort === 'newest') return [desc(Product.createdAt), asc(Product.id)];

  const byPosition = [
    asc(Product.position),
    desc(Product.createdAt),
    asc(Product.id),
  ];
  if (sort !== 'price_asc' && sort !== 'price_desc') return byPosition;

  // The price of the variant `loadProducts` returns.
  const shownPrice = variantPriceQuery({ currency, channelId }, (price) => ({
    price,
  }))
    .where(eq(ProductVariant.productId, Product.id))
    .orderBy(
      asc(ProductVariant.position),
      asc(ProductVariant.createdAt),
      asc(ProductVariant.id),
      asc(VariantPrice.currency)
    )
    .limit(1);
  return [
    sort === 'price_asc'
      ? sql`(${shownPrice}) asc nulls last`
      : sql`(${shownPrice}) desc nulls last`,
    ...byPosition,
  ];
}

/**
 * Load the products of a page, in the order of `ids`, with their first variant
 * and image.
 *
 * @param {string[]} ids
 * @param {string} [currency]
 */
async function loadProducts(ids, currency) {
  if (ids.length === 0) return [];
  const rows = await db.query.product.findMany({
    where: { id: { in: ids } },
    with: {
      variants: {
        orderBy: VARIANT_ORDER,
        limit: 1,
        with: {
          prices: {
            ...(currency ? { where: { currency } } : {}),
            orderBy: { currency: 'asc' },
          },
        },
      },
      media: {
        orderBy: { position: 'asc' },
        limit: 1,
        with: { media: true },
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

async function fetchPage({ where, sort, page, limit, currency, channelId }) {
  const rows = await db
    .select({ id: Product.id })
    .from(Product)
    .where(where)
    .orderBy(...listingOrder({ sort, currency, channelId }))
    .limit(limit)
    .offset((page - 1) * limit);
  return loadProducts(
    rows.map((row) => row.id),
    currency
  );
}

const NO_TEXT = sql`cast(null as text)`;

/**
 * Count the facets of every matching product, in one statement: the matches
 * are found once, and each facet aggregates over them.
 */
async function buildFacets({ where, currency, channelId, locale }) {
  const matched = db
    .$with('matched')
    .as(db.select({ id: Product.id }).from(Product).where(where));
  const matchedIds = () => db.select({ id: matched.id }).from(matched);

  /** One row of the union; every part has the same columns. */
  const row = (kind, { name = NO_TEXT, value = NO_TEXT, first, second }) => ({
    kind: sql`${sql.raw(`'${kind}'`)}`.as('kind'),
    name: sql`${name}`.as('name'),
    value: sql`${value}`.as('value'),
    first: sql`cast(${first} as integer)`.as('first'),
    second: sql`cast(${second ?? sql`null`} as integer)`.as('second'),
  });

  const facets = db
    .select(
      row('availability', {
        first: count(),
        second: sql`count(case when ${inArray(matched.id, inStockProductIds())} then 1 end)`,
      })
    )
    .from(matched)
    .unionAll(
      variantPriceQuery({ currency, channelId }, (price) =>
        row('price', { first: min(price), second: max(price) })
      ).where(inArray(ProductVariant.productId, matchedIds()))
    )
    .unionAll(
      db
        .select(
          row('category', { name: ProductCategory.categoryId, first: count() })
        )
        .from(ProductCategory)
        .where(inArray(ProductCategory.productId, matchedIds()))
        .groupBy(ProductCategory.categoryId)
    )
    .unionAll(
      db
        .select(
          row('attribute', {
            name: ProductAttribute.name,
            value: ProductAttributeValue.value,
            first: count(),
          })
        )
        .from(ProductAttribute)
        .leftJoin(
          ProductAttributeValue,
          eq(ProductAttributeValue.attributeId, ProductAttribute.id)
        )
        .where(inArray(ProductAttribute.productId, matchedIds()))
        .groupBy(ProductAttribute.name, ProductAttributeValue.value)
    )
    .as('facets');

  const rows = await db.with(matched).select().from(facets);
  const ofKind = (kind) => rows.filter((entry) => entry.kind === kind);

  const [availability] = ofKind('availability');
  const [price] = ofKind('price');

  const categoryRows = ofKind('category');
  const titles = locale
    ? await loadCategoryTitleMap(
        categoryRows.map((entry) => entry.name),
        locale
      )
    : new Map();
  const categories = categoryRows
    .map(({ name: id, first }) => ({
      id,
      name: titles.get(id) ?? id,
      count: first,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  /** @type {Map<string, { value: string, count: number }[]>} */
  const valuesByAttribute = new Map();
  for (const { name, value, first } of ofKind('attribute')) {
    if (!valuesByAttribute.has(name)) valuesByAttribute.set(name, []);
    // An attribute without values: the left join's empty row.
    if (value === null) continue;
    valuesByAttribute.get(name)?.push({ value, count: first });
  }
  const attributes = [...valuesByAttribute]
    .map(([name, values]) => ({
      name,
      values: values.sort(
        (a, b) => b.count - a.count || a.value.localeCompare(b.value)
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    categories,
    price: { min: price.first ?? 0, max: price.second ?? 0 },
    attributes,
    availability: { inStock: availability.second, total: availability.first },
  };
}

// ---------------------------------------------------------------------------
// Built-in database search provider
// ---------------------------------------------------------------------------

export const dbProvider = {
  name: 'Database',

  async search({
    query = '',
    filters = {},
    sort = 'relevance',
    page = 1,
    limit = 24,
    locale,
    currency,
  } = {}) {
    const { channelId } = filters;
    const where = matchCondition({ query, filters, locale, currency });

    const [rawProducts, facets] = await Promise.all([
      fetchPage({ where, sort, page, limit, currency, channelId }),
      buildFacets({ where, currency, channelId, locale }),
    ]);
    const { total } = facets.availability;

    const products = await applyChannelPricesToProducts(
      locale
        ? await localizeEntities('product', rawProducts, locale)
        : rawProducts,
      channelId,
      currency
    );

    logger.debug({ query, total, page, sort, channelId }, 'search:db');

    return { products, total, facets };
  },
};

// ---------------------------------------------------------------------------
// Exported for testing
// ---------------------------------------------------------------------------

export { _registry };

/** Reset registry state. Test use only — never call in production. */
export function __resetRegistry() {
  _registry.clear();
  _defaultProviderId = null;
}
