// app/core/reporting/kpis.server.js
// Overview KPIs, customers, ops, and dashboard aggregates.

import { and, count, eq, inArray, lt, ne, sum } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import {
  CheckoutSession,
  Customer,
  Order,
  ProductVariant,
  Refund,
} from '#/libs/db/schema/index.server.js';
import { loadProductTitleMap } from '#/core/catalog/translations.server.js';
import { LOW_STOCK_THRESHOLD } from '#/core/reporting/inventory.server.js';
import {
  getSalesByCategory,
  getSalesByProduct,
  getSalesOverTime,
} from '#/core/reporting/sales.server.js';
import {
  DEFAULT_REPORT_LIMIT,
  MAX_REPORT_LIMIT,
  PAID_ORDER_STATUSES,
  buildCreatedAtFilter,
  inRange,
  paidOrderCondition,
  parseDateRange,
} from '#/core/reporting/shared.server.js';

/** The step `placeOrder` gives a checkout session that became an order. */
const CHECKOUT_COMPLETED_STEP = 'completed';

const REFUND_COMPLETED_STATUSES = ['completed', 'succeeded', 'paid'];

/**
 * `SUM(column)` as a number (null without rows).
 *
 * @param {import('drizzle-orm').Column} column
 */
function sumOf(column) {
  return sum(column).mapWith(Number);
}

/**
 * Overview KPIs: revenue, orders, AOV, tax, discounts, refunds, conversion.
 *
 * @param {{ startDate?: string, endDate?: string }} params
 */
export async function getOverviewMetrics(params = {}) {
  const range = parseDateRange(params);
  const checkoutInRange = inRange(CheckoutSession.createdAt, range);

  const [
    [orderAgg],
    orderCount,
    [refundAgg],
    completedCheckouts,
    startedCheckouts,
  ] = await Promise.all([
    db
      .select({
        count: count(),
        totalCents: sumOf(Order.totalCents),
        taxCents: sumOf(Order.taxCents),
        discountCents: sumOf(Order.discountCents),
      })
      .from(Order)
      .where(paidOrderCondition(Order, range)),
    db.$count(Order, inRange(Order.createdAt, range)),
    db
      .select({ count: count(), amountCents: sumOf(Refund.amountCents) })
      .from(Refund)
      .where(
        and(
          inRange(Refund.createdAt, range),
          inArray(Refund.status, REFUND_COMPLETED_STATUSES)
        )
      ),
    db.$count(
      CheckoutSession,
      and(checkoutInRange, eq(CheckoutSession.step, CHECKOUT_COMPLETED_STEP))
    ),
    db.$count(CheckoutSession, checkoutInRange),
  ]);

  const paidOrders = orderAgg.count;
  const revenueCents = orderAgg.totalCents ?? 0;
  const taxCents = orderAgg.taxCents ?? 0;
  const discountCents = orderAgg.discountCents ?? 0;
  const refundCents = refundAgg.amountCents ?? 0;
  const refundCount = refundAgg.count;
  const aovCents = paidOrders > 0 ? Math.round(revenueCents / paidOrders) : 0;
  const conversionRate =
    startedCheckouts > 0
      ? Math.round((completedCheckouts / startedCheckouts) * 10000) / 100
      : 0;

  return {
    range: {
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    },
    orderCount,
    paidOrders,
    revenueCents,
    taxCents,
    discountCents,
    refundCents,
    refundCount,
    aovCents,
    conversionRate,
    completedCheckouts,
    startedCheckouts,
  };
}

/**
 * Load KPI data and recent orders for the admin home dashboard.
 */
export async function loadAdminDashboardData() {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

  const [
    totalOrders,
    [revenueAgg],
    abandonedCheckouts,
    lowStockCount,
    recentOrders,
  ] = await Promise.all([
    db.$count(Order),
    db
      .select({ totalCents: sumOf(Order.totalCents) })
      .from(Order)
      .where(inArray(Order.status, PAID_ORDER_STATUSES)),
    db.$count(
      CheckoutSession,
      and(
        ne(CheckoutSession.step, CHECKOUT_COMPLETED_STEP),
        lt(CheckoutSession.createdAt, oneHourAgo)
      )
    ),
    db.$count(
      ProductVariant,
      and(
        eq(ProductVariant.inventoryTracked, true),
        lt(ProductVariant.inventoryCount, 5)
      )
    ),
    db.query.order.findMany({
      limit: 10,
      orderBy: { createdAt: 'desc' },
      columns: {
        id: true,
        orderNumber: true,
        email: true,
        status: true,
        totalCents: true,
        currency: true,
        createdAt: true,
      },
      with: { customer: { columns: { email: true } } },
    }),
  ]);

  return {
    totalOrders,
    totalRevenueCents: revenueAgg.totalCents ?? 0,
    abandonedCheckouts,
    lowStockCount,
    recentOrders: recentOrders.map((order) => ({
      ...order,
      createdAt: order.createdAt.toISOString(),
    })),
  };
}

/**
 * Customer analytics for a date range.
 * Guest orders (null customerId) are excluded from order-based metrics.
 *
 * @param {{ startDate?: string, endDate?: string, limit?: number }} [params]
 * @returns {Promise<{
 *   range: { start: string, end: string },
 *   newCustomers: number,
 *   returningCustomers: number,
 *   ordersByNewVsReturning: {
 *     new: { orders: number, revenueCents: number },
 *     returning: { orders: number, revenueCents: number },
 *   },
 *   topCustomers: Array<{
 *     customerId: string,
 *     email: string | null,
 *     name: string | null,
 *     revenueCents: number,
 *     orderCount: number,
 *   }>,
 * }>}
 */
export async function getCustomerMetrics(params = {}) {
  const range = parseDateRange(params);
  const dateFilter = buildCreatedAtFilter(range);
  const limit = Math.min(
    Math.max(Number(params.limit) || DEFAULT_REPORT_LIMIT, 1),
    MAX_REPORT_LIMIT
  );
  const paid = { status: { in: PAID_ORDER_STATUSES } };

  const [newCustomers, allTimePaidCustomerIds, rangedPaidOrders] =
    await Promise.all([
      db.$count(Customer, inRange(Customer.createdAt, range)),
      db.query.order.findMany({
        where: { ...paid, customerId: { isNotNull: true } },
        columns: { customerId: true },
      }),
      db.query.order.findMany({
        where: {
          ...paid,
          customerId: { isNotNull: true },
          createdAt: dateFilter,
        },
        columns: { customerId: true, totalCents: true },
        with: {
          customer: {
            columns: { id: true, email: true, name: true, createdAt: true },
          },
        },
      }),
    ]);

  /** @type {Map<string, number>} */
  const allTimeCount = new Map();
  for (const row of allTimePaidCustomerIds) {
    if (!row.customerId) continue;
    allTimeCount.set(
      row.customerId,
      (allTimeCount.get(row.customerId) ?? 0) + 1
    );
  }

  const returningIds = new Set(
    [...allTimeCount.entries()]
      .filter(([, count]) => count >= 2)
      .map(([id]) => id)
  );

  const rangedCustomerIds = new Set(
    rangedPaidOrders.map((o) => o.customerId).filter(Boolean)
  );
  let returningCustomers = 0;
  for (const id of returningIds) {
    if (rangedCustomerIds.has(id)) returningCustomers += 1;
  }

  const ordersByNewVsReturning = {
    new: { orders: 0, revenueCents: 0 },
    returning: { orders: 0, revenueCents: 0 },
  };

  /** @type {Map<string, { customerId: string, email: string | null, name: string | null, revenueCents: number, orderCount: number }>} */
  const topMap = new Map();

  for (const order of rangedPaidOrders) {
    if (!order.customerId || !order.customer) continue;
    const isNew =
      order.customer.createdAt.getTime() >= range.start.getTime() &&
      order.customer.createdAt.getTime() <= range.end.getTime();
    const bucket = isNew
      ? ordersByNewVsReturning.new
      : ordersByNewVsReturning.returning;
    bucket.orders += 1;
    bucket.revenueCents += order.totalCents;

    const row = topMap.get(order.customerId) ?? {
      customerId: order.customerId,
      email: order.customer.email,
      name: order.customer.name,
      revenueCents: 0,
      orderCount: 0,
    };
    row.revenueCents += order.totalCents;
    row.orderCount += 1;
    topMap.set(order.customerId, row);
  }

  const topCustomers = [...topMap.values()]
    .sort(
      (a, b) => b.revenueCents - a.revenueCents || b.orderCount - a.orderCount
    )
    .slice(0, limit);

  return {
    range: {
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    },
    newCustomers,
    returningCustomers,
    ordersByNewVsReturning,
    topCustomers,
  };
}

/**
 * Operational metrics for agents and dashboards.
 * Abandoned checkouts and recent orders respect the date range;
 * low stock is a current snapshot.
 *
 * @param {{ startDate?: string, endDate?: string, limit?: number, locale?: string }} [params]
 * @returns {Promise<{
 *   range: { start: string, end: string },
 *   asOf: string,
 *   abandonedCheckouts: number,
 *   recentOrders: Array<Record<string, unknown>>,
 *   lowStock: {
 *     threshold: number,
 *     count: number,
 *     variants: Array<{
 *       id: string,
 *       sku: string | null,
 *       inventoryCount: number,
 *       title: string | null,
 *     }>,
 *   },
 * }>}
 */
export async function getOpsMetrics(params = {}) {
  const range = parseDateRange(params);
  const dateFilter = buildCreatedAtFilter(range);
  const limit = Math.min(
    Math.max(Number(params.limit) || DEFAULT_REPORT_LIMIT, 1),
    MAX_REPORT_LIMIT
  );
  const locale = params.locale;
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const lowStockWhere = {
    inventoryTracked: true,
    inventoryCount: { lt: LOW_STOCK_THRESHOLD },
  };

  const [abandonedCheckouts, recentOrders, lowStockCount, lowStockVariants] =
    await Promise.all([
      db.$count(
        CheckoutSession,
        and(
          ne(CheckoutSession.step, CHECKOUT_COMPLETED_STEP),
          inRange(CheckoutSession.createdAt, range),
          lt(CheckoutSession.createdAt, oneHourAgo)
        )
      ),
      db.query.order.findMany({
        where: { createdAt: dateFilter },
        limit,
        orderBy: { createdAt: 'desc' },
        columns: {
          id: true,
          orderNumber: true,
          email: true,
          status: true,
          totalCents: true,
          currency: true,
          createdAt: true,
        },
        with: { customer: { columns: { email: true } } },
      }),
      db.$count(
        ProductVariant,
        and(
          eq(ProductVariant.inventoryTracked, true),
          lt(ProductVariant.inventoryCount, LOW_STOCK_THRESHOLD)
        )
      ),
      db.query.productVariant.findMany({
        where: lowStockWhere,
        limit,
        orderBy: { inventoryCount: 'asc' },
        columns: {
          id: true,
          sku: true,
          inventoryCount: true,
          productId: true,
        },
      }),
    ]);

  const titleByProductId = await loadProductTitleMap(
    lowStockVariants.map((v) => v.productId),
    locale || undefined
  );

  return {
    range: {
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    },
    asOf: new Date().toISOString(),
    abandonedCheckouts,
    recentOrders: recentOrders.map((order) => ({
      ...order,
      createdAt: order.createdAt.toISOString(),
    })),
    lowStock: {
      threshold: LOW_STOCK_THRESHOLD,
      count: lowStockCount,
      variants: lowStockVariants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        inventoryCount: variant.inventoryCount,
        title: titleByProductId.get(variant.productId) ?? null,
      })),
    },
  };
}

/**
 * Full dashboard report payload.
 *
 * @param {{ startDate?: string, endDate?: string, limit?: number, locale?: string }} params
 */
export async function getDashboardReport(params = {}) {
  const [overview, salesOverTime, salesByProduct, salesByCategory, ops] =
    await Promise.all([
      getOverviewMetrics(params),
      getSalesOverTime(params),
      getSalesByProduct(params),
      getSalesByCategory(params),
      getOpsMetrics(params),
    ]);

  return { overview, salesOverTime, salesByProduct, salesByCategory, ops };
}
