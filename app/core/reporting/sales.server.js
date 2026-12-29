// app/core/reporting/sales.server.js
// Sales analytics: over-time, by product, by category. Each covers the paid
// orders in one currency: `params.currency`, or the shop's default.

import db from '#/libs/db/index.server.js';
import { loadCategoryTitleMap } from '#/core/catalog/translations.server.js';
import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';
import {
  DEFAULT_REPORT_LIMIT,
  MAX_REPORT_LIMIT,
  buildPaidOrderWhere,
  buildPaidOrderLineWhere,
  resolveReportCurrency,
} from '#/core/reporting/shared.server.js';

/**
 * Daily sales buckets for the date range.
 *
 * @param {{ startDate?: string, endDate?: string, currency?: string }} params
 */
export async function getSalesOverTime(params = {}) {
  const currency = await resolveReportCurrency(params);
  const orders = await db.query.order.findMany({
    where: buildPaidOrderWhere({ ...params, currency }),
    columns: {
      createdAt: true,
      totalCents: true,
      taxCents: true,
      discountCents: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  /** @type {Map<string, { date: string, orders: number, revenueCents: number, taxCents: number, discountCents: number }>} */
  const buckets = new Map();

  for (const order of orders) {
    const date = order.createdAt.toISOString().slice(0, 10);
    const bucket = buckets.get(date) ?? {
      date,
      orders: 0,
      revenueCents: 0,
      taxCents: 0,
      discountCents: 0,
    };
    bucket.orders += 1;
    bucket.revenueCents += order.totalCents;
    bucket.taxCents += order.taxCents;
    bucket.discountCents += order.discountCents;
    buckets.set(date, bucket);
  }

  return [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Revenue and quantity grouped by product (order line title / variant).
 *
 * @param {{ startDate?: string, endDate?: string, currency?: string, limit?: number }} params
 */
export async function getSalesByProduct(params = {}) {
  const limit = Math.min(
    Math.max(1, params.limit ?? DEFAULT_REPORT_LIMIT),
    MAX_REPORT_LIMIT
  );
  const currency = await resolveReportCurrency(params);

  const lines = await db.query.orderLine.findMany({
    where: buildPaidOrderLineWhere({ ...params, currency }),
    columns: {
      title: true,
      sku: true,
      variantId: true,
      quantity: true,
      totalCents: true,
    },
  });

  /** @type {Map<string, { title: string, sku: string|null, variantId: string|null, quantity: number, revenueCents: number }>} */
  const byKey = new Map();

  for (const line of lines) {
    const key = line.variantId ?? line.title;
    const row = byKey.get(key) ?? {
      title: line.title,
      sku: line.sku,
      variantId: line.variantId,
      quantity: 0,
      revenueCents: 0,
    };
    row.quantity += line.quantity;
    row.revenueCents += line.totalCents;
    byKey.set(key, row);
  }

  return [...byKey.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, limit);
}

/**
 * Revenue grouped by category. Lines with multiple categories split revenue
 * evenly, to the cent; lines without one (deleted products too) are
 * uncategorized. The groups add up to the revenue by product.
 *
 * @param {{ startDate?: string, endDate?: string, currency?: string, limit?: number, locale?: string }} params
 */
export async function getSalesByCategory(params = {}) {
  const limit = Math.min(
    Math.max(1, params.limit ?? DEFAULT_REPORT_LIMIT),
    MAX_REPORT_LIMIT
  );
  const locale = params.locale ?? DEFAULT_LOCALE;
  const currency = await resolveReportCurrency(params);

  const lines = await db.query.orderLine.findMany({
    where: buildPaidOrderLineWhere({ ...params, currency }),
    columns: { totalCents: true },
    with: {
      variant: {
        columns: {},
        with: {
          product: {
            columns: {},
            with: {
              categories: {
                columns: {},
                with: { category: { columns: { id: true } } },
              },
            },
          },
        },
      },
    },
  });

  const categoryIds = [
    ...new Set(
      lines.flatMap((line) =>
        (line.variant?.product?.categories ?? []).map((pc) => pc.category.id)
      )
    ),
  ];

  const titleById = await loadCategoryTitleMap(categoryIds, locale);

  /** @type {Map<string, { categoryId: string, title: string, revenueCents: number }>} */
  const byCategory = new Map();

  for (const line of lines) {
    const categories = line.variant?.product?.categories ?? [];
    if (categories.length === 0) {
      const uncategorized = byCategory.get('uncategorized') ?? {
        categoryId: 'uncategorized',
        title: 'Uncategorized',
        revenueCents: 0,
      };
      uncategorized.revenueCents += line.totalCents;
      byCategory.set('uncategorized', uncategorized);
      continue;
    }

    const share = Math.floor(line.totalCents / categories.length);
    const remainder = line.totalCents - share * categories.length;
    for (const [index, { category }] of categories.entries()) {
      const row = byCategory.get(category.id) ?? {
        categoryId: category.id,
        title: titleById.get(category.id) ?? category.id,
        revenueCents: 0,
      };
      // The first categories get the cents an even split leaves over.
      row.revenueCents += share + (index < remainder ? 1 : 0);
      byCategory.set(category.id, row);
    }
  }

  return [...byCategory.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, limit);
}
