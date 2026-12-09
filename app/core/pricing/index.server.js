// app/core/pricing/index.server.js
// B2B price lists and customer-group-aware variant pricing.

import { and, eq } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  CustomerGroup,
  CustomerGroupMember,
  PriceList,
  PriceListEntry,
} from '#/libs/db/schema/index.server.js';
import { loadProductTitleMap } from '#/core/catalog/translations.server.js';
import { getChannelPriceOverride } from '#/core/channels/index.server.js';

/**
 * Whether a price list is active for the given timestamp.
 *
 * @param {object} priceList
 * @param {Date} [now]
 */
export function isPriceListActive(priceList, now = new Date()) {
  if (!priceList.active) return false;
  if (priceList.startsAt && priceList.startsAt > now) return false;
  if (priceList.expiresAt && priceList.expiresAt <= now) return false;
  return true;
}

/**
 * Relational-query `OR` filter for price lists scoped to customer groups.
 *
 * @param {string[]} customerGroupIds
 */
export function buildPriceListGroupWhere(customerGroupIds) {
  return [
    { customerGroupId: { isNull: true } },
    ...(customerGroupIds.length
      ? [{ customerGroupId: { in: customerGroupIds } }]
      : []),
  ];
}

/**
 * Pick the lowest applicable price from base, channel, and price list sources.
 *
 * @param {{
 *   basePriceCents?: number|null,
 *   channelPriceCents?: number|null,
 *   channelId?: string,
 *   priceLists?: object[],
 *   variantId: string,
 *   quantity?: number,
 *   now?: Date,
 * }} params
 * @returns {{ priceCents: number, source: 'base'|'price_list'|'channel', priceListId?: string, channelId?: string }|null}
 */
export function pickBestVariantPrice({
  basePriceCents = null,
  channelPriceCents = null,
  channelId,
  priceLists = [],
  variantId,
  quantity = 1,
  now = new Date(),
}) {
  let bestPrice = basePriceCents ?? null;
  let bestSource = basePriceCents != null ? 'base' : null;
  let bestPriceListId;
  let bestChannelId;

  if (channelPriceCents != null) {
    if (bestPrice == null || channelPriceCents < bestPrice) {
      bestPrice = channelPriceCents;
      bestSource = 'channel';
      bestChannelId = channelId;
      bestPriceListId = undefined;
    }
  }

  for (const priceList of priceLists) {
    if (!isPriceListActive(priceList, now)) continue;

    const entry = priceList.entries
      ?.filter(
        (row) => row.variantId === variantId && row.minQuantity <= quantity
      )
      .sort((a, b) => b.minQuantity - a.minQuantity)[0];
    if (!entry) continue;

    if (bestPrice == null || entry.priceCents < bestPrice) {
      bestPrice = entry.priceCents;
      bestSource = 'price_list';
      bestPriceListId = priceList.id;
      bestChannelId = undefined;
    }
  }

  if (bestPrice == null || bestSource == null) return null;

  return {
    priceCents: bestPrice,
    source: bestSource,
    priceListId: bestPriceListId,
    channelId: bestChannelId,
  };
}

/**
 * List customer group IDs for a customer.
 * @param {string} customerId
 */
export async function getCustomerGroupIds(customerId) {
  if (!customerId) return [];
  const rows = await db.query.customerGroupMember.findMany({
    where: { customerId },
    columns: { customerGroupId: true },
  });
  return rows.map((row) => row.customerGroupId);
}

/**
 * Resolve customer group IDs from explicit ids or a customer record.
 *
 * @param {{
 *   customerId?: string,
 *   customerGroupId?: string,
 *   customerGroupIds?: string[],
 * }} params
 */
export async function resolveCustomerGroupIds({
  customerId,
  customerGroupId,
  customerGroupIds,
} = {}) {
  if (customerGroupIds?.length) return customerGroupIds;
  if (customerGroupId) return [customerGroupId];
  if (customerId) return getCustomerGroupIds(customerId);
  return [];
}

async function loadActivePriceLists({
  currency,
  customerGroupIds,
  variantIds,
}) {
  return db.query.priceList.findMany({
    where: {
      active: true,
      currency,
      OR: buildPriceListGroupWhere(customerGroupIds),
    },
    orderBy: { priority: 'desc', createdAt: 'desc' },
    with: {
      entries: {
        where: {
          variantId: { in: variantIds },
        },
        orderBy: { minQuantity: 'desc' },
      },
    },
  });
}

/**
 * Resolve the best unit price for a variant in a currency.
 * Honors active price lists for the customer's groups and quantity breaks.
 *
 * @param {{
 *   variantId: string,
 *   currency: string,
 *   quantity?: number,
 *   customerGroupIds?: string[],
 *   salesChannelId?: string,
 * }} params
 * @returns {Promise<{ priceCents: number, source: 'base'|'price_list'|'channel', priceListId?: string, channelId?: string }|null>}
 */
export async function resolveVariantPrice({
  variantId,
  currency,
  quantity = 1,
  customerGroupIds = [],
  salesChannelId,
}) {
  const [base, channelOverride, priceLists] = await Promise.all([
    db.query.variantPrice.findFirst({
      where: { variantId, currency },
    }),
    salesChannelId
      ? getChannelPriceOverride(salesChannelId, variantId, currency)
      : null,
    loadActivePriceLists({
      currency,
      customerGroupIds,
      variantIds: [variantId],
    }),
  ]);

  return pickBestVariantPrice({
    basePriceCents: base?.priceCents ?? null,
    channelPriceCents: channelOverride?.priceCents ?? null,
    channelId: salesChannelId,
    priceLists,
    variantId,
    quantity,
  });
}

/**
 * Resolve prices for multiple variant/quantity pairs with batched queries.
 *
 * @param {Array<{ variantId: string, quantity?: number }>} items
 * @param {{
 *   currency: string,
 *   customerGroupIds?: string[],
 *   salesChannelId?: string,
 * }} options
 * @returns {Promise<Map<string, { priceCents: number, source: 'base'|'price_list'|'channel', priceListId?: string, channelId?: string }>>}
 */
export async function resolveVariantPrices(
  items,
  { currency, customerGroupIds = [], salesChannelId } = {}
) {
  const results = new Map();
  if (!items?.length) return results;

  const variantIds = [...new Set(items.map((item) => item.variantId))];

  const [basePrices, channelOverrides, priceLists] = await Promise.all([
    db.query.variantPrice.findMany({
      where: { variantId: { in: variantIds }, currency },
    }),
    salesChannelId
      ? db.query.channelPriceOverride.findMany({
          where: {
            channelId: salesChannelId,
            variantId: { in: variantIds },
            currency,
          },
        })
      : [],
    loadActivePriceLists({ currency, customerGroupIds, variantIds }),
  ]);

  const baseByVariant = Object.fromEntries(
    basePrices.map((row) => [row.variantId, row.priceCents])
  );
  const channelByVariant = Object.fromEntries(
    channelOverrides.map((row) => [row.variantId, row.priceCents])
  );

  for (const item of items) {
    const resolved = pickBestVariantPrice({
      basePriceCents: baseByVariant[item.variantId] ?? null,
      channelPriceCents: channelByVariant[item.variantId] ?? null,
      channelId: salesChannelId,
      priceLists,
      variantId: item.variantId,
      quantity: item.quantity ?? 1,
    });
    if (resolved) {
      results.set(`${item.variantId}:${item.quantity ?? 1}`, resolved);
    }
  }

  return results;
}

/**
 * Re-price cart lines using resolved price lists.
 * @param {object} cart - cart with lines
 * @param {{ customerId?: string, customerGroupIds?: string[], salesChannelId?: string }} options
 */
export async function applyPriceListToCartLines(
  cart,
  { customerId, customerGroupIds, salesChannelId } = {}
) {
  if (!cart?.lines?.length) return cart;

  const groupIds = await resolveCustomerGroupIds({
    customerId,
    customerGroupIds,
  });
  const priceByLineKey = await resolveVariantPrices(cart.lines, {
    currency: cart.currency,
    customerGroupIds: groupIds,
    salesChannelId,
  });

  const lines = cart.lines.map((line) => {
    const resolved = priceByLineKey.get(`${line.variantId}:${line.quantity}`);
    if (!resolved) return line;
    return {
      ...line,
      priceCentsSnapshot: resolved.priceCents,
    };
  });

  return { ...cart, lines };
}

// ---------------------------------------------------------------------------
// Customer groups CRUD
// ---------------------------------------------------------------------------

/** Member and price list counts of a customer group. */
const CUSTOMER_GROUP_COUNTS = {
  memberCount: (group) =>
    db.$count(
      CustomerGroupMember,
      eq(CustomerGroupMember.customerGroupId, group.id)
    ),
  priceListCount: (group) =>
    db.$count(PriceList, eq(PriceList.customerGroupId, group.id)),
};

/** Entry count of a price list. */
const PRICE_LIST_COUNTS = {
  entryCount: (list) =>
    db.$count(PriceListEntry, eq(PriceListEntry.priceListId, list.id)),
};

/** @param {{ memberCount: unknown, priceListCount: unknown }} group */
function withGroupCounts({ memberCount, priceListCount, ...group }) {
  return {
    ...group,
    _count: {
      members: Number(memberCount),
      priceLists: Number(priceListCount),
    },
  };
}

/** @param {{ entryCount: unknown }} list */
function withEntryCount({ entryCount, ...list }) {
  return { ...list, _count: { entries: Number(entryCount) } };
}

export async function listCustomerGroups() {
  const groups = await db.query.customerGroup.findMany({
    orderBy: { name: 'asc' },
    extras: CUSTOMER_GROUP_COUNTS,
  });
  return groups.map(withGroupCounts);
}

/**
 * Load a customer group with members for the admin detail page.
 *
 * @param {string} id
 * @returns {Promise<object | null>}
 */
export async function getCustomerGroup(id) {
  const group = await db.query.customerGroup.findFirst({
    where: { id },
    extras: CUSTOMER_GROUP_COUNTS,
    with: {
      members: {
        with: {
          customer: { columns: { id: true, email: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  return group ? withGroupCounts(group) : null;
}

export async function listCustomerGroupMembers() {
  return db.query.customerGroupMember.findMany({
    with: {
      customer: { columns: { id: true, email: true, name: true } },
      group: { columns: { id: true, name: true } },
    },
  });
}

export async function createCustomerGroup({ name, handle }) {
  const [group] = await db
    .insert(CustomerGroup)
    .values({ name, handle })
    .returning();
  return group;
}

export async function addCustomerToGroup(customerGroupId, customerId) {
  await db
    .insert(CustomerGroupMember)
    .values({ customerGroupId, customerId })
    .onConflictDoNothing({
      target: [
        CustomerGroupMember.customerGroupId,
        CustomerGroupMember.customerId,
      ],
    });
  return db.query.customerGroupMember.findFirst({
    where: { customerGroupId, customerId },
  });
}

export async function removeCustomerFromGroup(customerGroupId, customerId) {
  return oneRow(
    await db
      .delete(CustomerGroupMember)
      .where(
        and(
          eq(CustomerGroupMember.customerGroupId, customerGroupId),
          eq(CustomerGroupMember.customerId, customerId)
        )
      )
      .returning(),
    'Customer group member not found'
  );
}

// ---------------------------------------------------------------------------
// Price list CRUD
// ---------------------------------------------------------------------------

export async function listPriceLists() {
  const lists = await db.query.priceList.findMany({
    orderBy: { priority: 'desc', name: 'asc' },
    with: { customerGroup: true },
    extras: PRICE_LIST_COUNTS,
  });
  return lists.map(withEntryCount);
}

/**
 * Load a price list with entries for the admin detail page.
 * Product titles come from Translation rows (Product has no title column).
 *
 * @param {string} id
 * @param {string} [locale='en']
 * @returns {Promise<object | null>}
 */
export async function getPriceList(id, locale = 'en') {
  const row = await db.query.priceList.findFirst({
    where: { id },
    extras: PRICE_LIST_COUNTS,
    with: {
      customerGroup: true,
      entries: {
        with: {
          variant: {
            columns: { id: true, sku: true },
            with: { product: { columns: { id: true } } },
          },
        },
        orderBy: { variantId: 'asc', minQuantity: 'asc' },
      },
    },
  });

  if (!row) return null;
  const priceList = withEntryCount(row);

  const productIds = priceList.entries
    .map(
      /** @param {{ variant?: { product?: { id?: string } } }} entry */ (
        entry
      ) => entry.variant?.product?.id
    )
    .filter(Boolean);
  const titleMap = await loadProductTitleMap(productIds, locale);

  return {
    ...priceList,
    entries: priceList.entries.map(
      /** @param {{ variant?: { product?: { id: string } } }} entry */ (
        entry
      ) => {
        const product = entry.variant?.product;
        if (!product) return entry;
        return {
          ...entry,
          variant: {
            ...entry.variant,
            product: {
              ...product,
              title: titleMap.get(product.id) ?? null,
            },
          },
        };
      }
    ),
  };
}

export async function createPriceList(data) {
  const [priceList] = await db.insert(PriceList).values(data).returning();
  return priceList;
}

export async function upsertPriceListEntry({
  priceListId,
  variantId,
  priceCents,
  minQuantity = 1,
}) {
  const [entry] = await db
    .insert(PriceListEntry)
    .values({ priceListId, variantId, priceCents, minQuantity })
    .onConflictDoUpdate({
      target: [
        PriceListEntry.priceListId,
        PriceListEntry.variantId,
        PriceListEntry.minQuantity,
      ],
      set: { priceCents },
    })
    .returning();
  return entry;
}
