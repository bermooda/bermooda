// app/core/reporting/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Cart,
  Category,
  CheckoutSession,
  ExportRun,
  InventoryLevel,
  OrderLine,
  ProductCategory,
  Refund,
  ScheduledExport,
  Translation,
  VariantPrice,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual, match } from '#/test/helpers/expect.js';
import {
  insertCustomer,
  insertLocation,
  insertOrder,
  insertRow,
  insertRows,
  insertVariant,
} from '#/test/helpers/rows.js';

const {
  parseDateRange,
  parseReportParams,
  getOverviewMetrics,
  getSalesOverTime,
  getSalesByProduct,
  getSalesByCategory,
  getDashboardReport,
  loadAdminDashboardData,
  getOpsMetrics,
  getCustomerMetrics,
  getInventoryMetrics,
  getExportMetrics,
} = await import('#/core/reporting/index.server.js');

const JANUARY = { startDate: '2026-01-01', endDate: '2026-01-31' };
const IN_JANUARY = new Date('2026-01-15T12:00:00.000Z');
const IN_FEBRUARY = new Date('2026-02-15T12:00:00.000Z');

/**
 * @param {Date} createdAt
 * @param {string} [step]
 */
async function insertCheckout(createdAt, step = 'information') {
  const cart = await insertRow(Cart, { token: crypto.randomUUID() });
  return insertRow(CheckoutSession, { cartId: cart.id, step, createdAt });
}

/** @param {string} productId @param {string} title */
function productTitle(productId, title) {
  return insertRow(Translation, {
    entityType: 'product',
    entityId: productId,
    locale: 'en',
    field: 'title',
    value: title,
  });
}

describe('reporting', () => {
  beforeEach(resetDatabase);

  it('parseDateRange defaults to the start of the day 30 days ago', () => {
    const { start, end } = parseDateRange({});
    expect(Math.abs(Date.now() - end.getTime())).toBeLessThan(1000);
    const day = new Date(end);
    day.setUTCDate(day.getUTCDate() - 30);
    day.setUTCHours(0, 0, 0, 0);
    expect(start.toISOString()).toBe(day.toISOString());
  });

  it('parseDateRange counts whole days back from an end date', () => {
    const { start, end } = parseDateRange({ endDate: '2026-01-31' });
    expect(start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-31T23:59:59.999Z');
  });

  it('includes the first and last millisecond of the range, and no more', async () => {
    for (const [createdAt, totalCents] of [
      ['2025-12-31T23:59:59.999Z', 1],
      ['2026-01-01T00:00:00.000Z', 10],
      ['2026-01-31T23:59:59.999Z', 100],
      ['2026-02-01T00:00:00.000Z', 1000],
    ]) {
      await insertOrder({
        status: 'paid',
        totalCents,
        createdAt: new Date(createdAt),
      });
    }

    const { overview, salesOverTime } = await getDashboardReport(JANUARY);

    expect(overview.revenueCents).toBe(110);
    expect(salesOverTime).toMatchObject([
      { date: '2026-01-01', revenueCents: 10 },
      { date: '2026-01-31', revenueCents: 100 },
    ]);
  });

  it('parseDateRange honors explicit dates', () => {
    const { start, end } = parseDateRange({
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });
    expect(start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-31T23:59:59.999Z');
  });

  it('parseReportParams reads a currency code and ignores anything else', () => {
    expect(parseReportParams({ currency: ' eur ' }).currency).toBe('EUR');
    expect(parseReportParams({ currency: 'euros' })).not.toHaveProperty(
      'currency'
    );
  });

  it('parseReportParams normalizes filters and caps limit', () => {
    const params = new URLSearchParams({
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      limit: '500',
      locale: 'de',
    });
    expect(parseReportParams(params)).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      locale: 'de',
      limit: 100,
    });
  });

  it('getOverviewMetrics computes AOV, refunds and conversion in range', async () => {
    const paid = await insertOrder({
      status: 'paid',
      totalCents: 6000,
      taxCents: 500,
      discountCents: 300,
      createdAt: IN_JANUARY,
    });
    await insertOrder({
      status: 'fulfilled',
      totalCents: 4000,
      taxCents: 300,
      discountCents: 200,
      createdAt: IN_JANUARY,
    });
    await insertOrder({ status: 'pending', createdAt: IN_JANUARY });
    await insertOrder({ status: 'paid', createdAt: IN_FEBRUARY });
    await insertRows(Refund, [
      {
        orderId: paid.id,
        amountCents: 1000,
        status: 'completed',
        createdAt: IN_JANUARY,
      },
      {
        orderId: paid.id,
        amountCents: 999,
        status: 'pending',
        createdAt: IN_JANUARY,
      },
    ]);
    await insertCheckout(IN_JANUARY, 'completed');
    for (let i = 0; i < 4; i += 1) await insertCheckout(IN_JANUARY);
    await insertCheckout(IN_FEBRUARY, 'completed');

    const result = await getOverviewMetrics(JANUARY);

    expect(result).toMatchObject({
      orderCount: 3,
      paidOrders: 2,
      revenueCents: 10000,
      taxCents: 800,
      discountCents: 500,
      refundCents: 1000,
      refundCount: 1,
      aovCents: 5000,
      completedCheckouts: 1,
      startedCheckouts: 5,
      conversionRate: 20,
    });
  });

  it('counts orders the payment provider confirmed as paid', async () => {
    const variant = await insertVariant();
    const customer = await insertCustomer({ createdAt: IN_JANUARY });
    const order = await insertOrder({
      status: 'confirmed',
      totalCents: 2500,
      customerId: customer.id,
      createdAt: IN_JANUARY,
    });
    await insertRow(OrderLine, {
      orderId: order.id,
      variantId: variant.id,
      title: 'Lamp',
      quantity: 1,
      priceCents: 2500,
      totalCents: 2500,
    });

    const report = await getDashboardReport(JANUARY);
    const customers = await getCustomerMetrics(JANUARY);

    expect(report.overview).toMatchObject({
      paidOrders: 1,
      revenueCents: 2500,
      aovCents: 2500,
    });
    expect(report.salesOverTime[0].revenueCents).toBe(2500);
    expect(report.salesByProduct[0].revenueCents).toBe(2500);
    expect(report.salesByCategory[0].revenueCents).toBe(2500);
    expect(customers.topCustomers[0].revenueCents).toBe(2500);
  });

  it('never adds up amounts in different currencies', async () => {
    const customer = await insertCustomer({ createdAt: IN_JANUARY });
    const variant = await insertVariant();
    const orders = {};
    for (const [currency, totalCents] of [
      ['USD', 1000],
      ['EUR', 7000],
      ['EUR', 2000],
    ]) {
      const order = await insertOrder({
        status: 'paid',
        currency,
        totalCents,
        taxCents: totalCents / 10,
        customerId: customer.id,
        createdAt: IN_JANUARY,
      });
      orders[currency] = order;
      await insertRow(OrderLine, {
        orderId: order.id,
        variantId: variant.id,
        title: 'Lamp',
        quantity: 1,
        priceCents: totalCents,
        totalCents,
      });
    }
    await insertRows(Refund, [
      { orderId: orders.EUR.id, amountCents: 500, status: 'completed' },
      { orderId: orders.USD.id, amountCents: 100, status: 'completed' },
    ]);
    await db.update(Refund).set({ createdAt: IN_JANUARY });

    const usd = await getDashboardReport(JANUARY);
    const eur = await getDashboardReport({ ...JANUARY, currency: 'EUR' });

    expect(usd.overview).toMatchObject({
      currency: 'USD',
      orderCount: 3,
      paidOrders: 1,
      revenueCents: 1000,
      aovCents: 1000,
      taxCents: 100,
      refundCents: 100,
    });
    expect(eur.overview).toMatchObject({
      currency: 'EUR',
      orderCount: 3,
      paidOrders: 2,
      revenueCents: 9000,
      aovCents: 4500,
      taxCents: 900,
      refundCents: 500,
    });
    expect(
      usd.overview.byCurrency.map((row) => [row.currency, row.revenueCents])
    ).toEqual([
      ['EUR', 9000],
      ['USD', 1000],
    ]);
    for (const [report, revenueCents] of [
      [usd, 1000],
      [eur, 9000],
    ]) {
      expect(report.salesOverTime[0].revenueCents).toBe(revenueCents);
      expect(report.salesByProduct[0].revenueCents).toBe(revenueCents);
      expect(report.salesByCategory[0].revenueCents).toBe(revenueCents);
    }

    const customers = await getCustomerMetrics({
      ...JANUARY,
      currency: 'EUR',
    });
    expect(customers.returningCustomers).toBe(1);
    expect(customers.topCustomers).toMatchObject([
      { revenueCents: 9000, orderCount: 2 },
    ]);

    const dashboard = await loadAdminDashboardData();
    expect(dashboard.totalRevenueCents).toBe(1000);
    expect(dashboard.otherRevenue).toEqual([
      { currency: 'EUR', totalCents: 9000 },
    ]);
  });

  it('getOverviewMetrics answers zeros without data', async () => {
    const result = await getOverviewMetrics(JANUARY);

    expect(result).toMatchObject({
      orderCount: 0,
      paidOrders: 0,
      revenueCents: 0,
      refundCents: 0,
      aovCents: 0,
      conversionRate: 0,
    });
  });

  it('getSalesOverTime buckets paid orders by date', async () => {
    await insertOrder({
      status: 'paid',
      totalCents: 2000,
      createdAt: new Date('2026-01-10T12:00:00Z'),
    });
    await insertOrder({
      status: 'paid',
      totalCents: 3000,
      createdAt: new Date('2026-01-10T15:00:00Z'),
    });
    await insertOrder({
      status: 'refunded',
      totalCents: 1000,
      createdAt: new Date('2026-01-11T09:00:00Z'),
    });
    await insertOrder({
      status: 'cancelled',
      createdAt: new Date('2026-01-11T09:00:00Z'),
    });

    const buckets = await getSalesOverTime(JANUARY);

    expect(buckets).toHaveLength(2);
    expect(buckets[0]).toMatchObject({
      date: '2026-01-10',
      orders: 2,
      revenueCents: 5000,
    });
    expect(buckets[1]).toMatchObject({
      date: '2026-01-11',
      orders: 1,
      revenueCents: 1000,
    });
  });

  it('getSalesByProduct aggregates lines of paid orders', async () => {
    const shirt = await insertVariant({ sku: 'TS-1' });
    const hat = await insertVariant({ sku: 'H-1' });
    const order = await insertOrder({ status: 'paid', createdAt: IN_JANUARY });
    const pending = await insertOrder({
      status: 'pending',
      createdAt: IN_JANUARY,
    });
    /** @param {string} orderId @param {object} line */
    const line = (orderId, values) =>
      insertRow(OrderLine, { orderId, priceCents: 0, ...values });
    await line(order.id, {
      title: 'T-Shirt',
      sku: 'TS-1',
      variantId: shirt.id,
      quantity: 2,
      totalCents: 4000,
    });
    await line(order.id, {
      title: 'T-Shirt',
      sku: 'TS-1',
      variantId: shirt.id,
      quantity: 1,
      totalCents: 2000,
    });
    await line(order.id, {
      title: 'Hat',
      sku: 'H-1',
      variantId: hat.id,
      quantity: 1,
      totalCents: 1500,
    });
    await line(pending.id, {
      title: 'Hat',
      variantId: hat.id,
      quantity: 9,
      totalCents: 9000,
    });

    const rows = await getSalesByProduct({ ...JANUARY, limit: 10 });

    expect(rows).toEqual([
      {
        title: 'T-Shirt',
        sku: 'TS-1',
        variantId: shirt.id,
        quantity: 3,
        revenueCents: 6000,
      },
      {
        title: 'Hat',
        sku: 'H-1',
        variantId: hat.id,
        quantity: 1,
        revenueCents: 1500,
      },
    ]);
  });

  it('getSalesByCategory splits revenue across categories and labels uncategorized', async () => {
    const [shirts, sale] = await insertRows(Category, [{}, {}]);
    await insertRows(Translation, [
      {
        entityType: 'category',
        entityId: shirts.id,
        locale: 'en',
        field: 'title',
        value: 'Shirts',
      },
      {
        entityType: 'category',
        entityId: sale.id,
        locale: 'en',
        field: 'title',
        value: 'Sale',
      },
    ]);
    const shirt = await insertVariant();
    await insertRows(ProductCategory, [
      { productId: shirt.productId, categoryId: shirts.id },
      { productId: shirt.productId, categoryId: sale.id },
    ]);
    const plain = await insertVariant();
    const order = await insertOrder({ status: 'paid', createdAt: IN_JANUARY });
    await insertRows(OrderLine, [
      {
        orderId: order.id,
        variantId: shirt.id,
        title: 'Shirt',
        quantity: 1,
        priceCents: 3000,
        totalCents: 3000,
      },
      {
        orderId: order.id,
        variantId: plain.id,
        title: 'Plain',
        quantity: 1,
        priceCents: 1000,
        totalCents: 1000,
      },
      {
        orderId: order.id,
        title: 'Custom',
        quantity: 1,
        priceCents: 500,
        totalCents: 500,
      },
    ]);

    const rows = await getSalesByCategory({
      ...JANUARY,
      limit: 10,
      locale: 'en',
    });

    expectEqual(
      rows,
      match.arrayContaining([
        { categoryId: shirts.id, title: 'Shirts', revenueCents: 1500 },
        { categoryId: sale.id, title: 'Sale', revenueCents: 1500 },
        {
          categoryId: 'uncategorized',
          title: 'Uncategorized',
          revenueCents: 1500,
        },
      ])
    );
    expect(rows).toHaveLength(3);
  });

  it('getSalesByCategory splits to the cent', async () => {
    const categories = await insertRows(Category, [{}, {}, {}]);
    const variant = await insertVariant();
    await insertRows(
      ProductCategory,
      categories.map(({ id }) => ({
        productId: variant.productId,
        categoryId: id,
      }))
    );
    const order = await insertOrder({ status: 'paid', createdAt: IN_JANUARY });
    await insertRow(OrderLine, {
      orderId: order.id,
      variantId: variant.id,
      title: 'Lamp',
      quantity: 1,
      priceCents: 1000,
      totalCents: 1000,
    });

    const rows = await getSalesByCategory(JANUARY);

    expect(rows.map((row) => row.revenueCents)).toEqual([334, 333, 333]);
  });

  it('getCustomerMetrics ignores orders placed after the range', async () => {
    const customer = await insertCustomer({ createdAt: IN_JANUARY });
    for (const createdAt of [IN_JANUARY, IN_FEBRUARY]) {
      await insertOrder({ customerId: customer.id, status: 'paid', createdAt });
    }

    const january = await getCustomerMetrics(JANUARY);
    const february = await getCustomerMetrics({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    });

    expect(january.returningCustomers).toBe(0);
    expect(february.returningCustomers).toBe(1);
  });

  it('getDashboardReport composes all sections', async () => {
    await insertOrder({
      status: 'paid',
      totalCents: 1000,
      createdAt: IN_JANUARY,
    });

    const report = await getDashboardReport(JANUARY);

    expectEqual(report, {
      overview: match.objectContaining({ revenueCents: 1000 }),
      salesOverTime: [
        match.objectContaining({ date: '2026-01-15', revenueCents: 1000 }),
      ],
      salesByProduct: [],
      salesByCategory: [],
      ops: match.objectContaining({
        abandonedCheckouts: 0,
        lowStock: match.objectContaining({ count: 0, threshold: 5 }),
      }),
    });
  });

  it('getOpsMetrics ranges abandoned/recent and snapshots low stock', async () => {
    for (let i = 0; i < 4; i += 1) await insertCheckout(IN_JANUARY);
    await insertCheckout(IN_JANUARY, 'completed');
    await insertCheckout(IN_FEBRUARY);
    const customer = await insertCustomer({ email: 'buyer@example.com' });
    const order = await insertOrder({
      orderNumber: '1001',
      status: 'paid',
      totalCents: 2500,
      customerId: customer.id,
      createdAt: IN_JANUARY,
    });
    await insertOrder({ createdAt: IN_FEBRUARY });
    const low = await insertVariant({
      sku: 'SKU-1',
      inventoryTracked: true,
      inventoryCount: 1,
    });
    await productTitle(low.productId, 'Hat');
    await insertVariant({
      sku: 'SKU-2',
      inventoryTracked: true,
      inventoryCount: 3,
    });
    await insertVariant({ inventoryTracked: true, inventoryCount: 5 });
    await insertVariant({ inventoryTracked: false, inventoryCount: 0 });

    const ops = await getOpsMetrics({ ...JANUARY, limit: 1 });

    expect(ops.abandonedCheckouts).toBe(4);
    expectEqual(ops.recentOrders, [
      {
        id: order.id,
        orderNumber: '1001',
        email: 'buyer@example.com',
        status: 'paid',
        totalCents: 2500,
        currency: 'USD',
        createdAt: '2026-01-15T12:00:00.000Z',
        customer: { email: 'buyer@example.com' },
      },
    ]);
    expect(ops.lowStock).toEqual({
      threshold: 5,
      count: 2,
      variants: [{ id: low.id, sku: 'SKU-1', inventoryCount: 1, title: 'Hat' }],
    });
    expect(ops.range.start).toBe('2026-01-01T00:00:00.000Z');
    expect(ops.range.end).toBe('2026-01-31T23:59:59.999Z');
    expect(typeof ops.asOf).toBe('string');
  });

  it('getCustomerMetrics splits new vs returning and ranks top spenders', async () => {
    const before = new Date('2025-06-01T00:00:00.000Z');
    const c1 = await insertCustomer({
      email: 'a@example.com',
      name: 'A',
      createdAt: before,
    });
    const c2 = await insertCustomer({
      email: 'b@example.com',
      name: 'B',
      createdAt: IN_JANUARY,
    });
    const c3 = await insertCustomer({ createdAt: before });
    await insertCustomer({ createdAt: IN_JANUARY });
    await insertCustomer({ createdAt: IN_JANUARY });
    // all-time paid: c1×2, c2×2, c3×1 → returning candidates {c1, c2}
    await insertOrder({ customerId: c1.id, status: 'paid', createdAt: before });
    await insertOrder({
      customerId: c1.id,
      status: 'paid',
      totalCents: 5000,
      createdAt: IN_JANUARY,
    });
    await insertOrder({
      customerId: c2.id,
      status: 'paid',
      totalCents: 3000,
      createdAt: IN_JANUARY,
    });
    await insertOrder({
      customerId: c2.id,
      status: 'fulfilled',
      totalCents: 2000,
      createdAt: IN_JANUARY,
    });
    await insertOrder({ customerId: c3.id, status: 'paid', createdAt: before });
    await insertOrder({ status: 'paid', createdAt: IN_JANUARY });

    const result = await getCustomerMetrics({ ...JANUARY, limit: 10 });

    expect(result.newCustomers).toBe(3);
    expect(result.returningCustomers).toBe(2);
    expect(result.ordersByNewVsReturning).toEqual({
      new: { orders: 2, revenueCents: 5000 },
      returning: { orders: 1, revenueCents: 5000 },
    });
    expect(result.topCustomers).toEqual([
      {
        customerId: c2.id,
        email: 'b@example.com',
        name: 'B',
        revenueCents: 5000,
        orderCount: 2,
      },
      {
        customerId: c1.id,
        email: 'a@example.com',
        name: 'A',
        revenueCents: 5000,
        orderCount: 1,
      },
    ]);
    expect(result.range.start).toBe('2026-01-01T00:00:00.000Z');
  });

  it('getInventoryMetrics snapshots stock, value, and by-location', async () => {
    const v1 = await insertVariant({
      sku: 'SKU-1',
      inventoryTracked: true,
      inventoryCount: 2,
    });
    await productTitle(v1.productId, 'Hat');
    const v2 = await insertVariant({
      sku: 'SKU-2',
      inventoryTracked: true,
      inventoryCount: 0,
    });
    await insertRows(VariantPrice, [
      { variantId: v1.id, currency: 'USD', priceCents: 1000 },
      { variantId: v1.id, currency: 'EUR', priceCents: 9999 },
      { variantId: v2.id, currency: 'USD', priceCents: 500 },
    ]);
    const warehouse = await insertLocation({ name: 'Warehouse', code: 'WH' });
    const closed = await insertLocation({ active: false });
    await insertRows(InventoryLevel, [
      { locationId: warehouse.id, variantId: v1.id, quantity: 2 },
      { locationId: warehouse.id, variantId: v2.id, quantity: 0 },
      { locationId: closed.id, variantId: v1.id, quantity: 7 },
    ]);

    const inv = await getInventoryMetrics({
      currency: 'USD',
      limit: 10,
      locale: 'en',
    });

    expectEqual(inv.asOf, match.any(String));
    expect(inv.lowStock).toEqual({
      count: 1,
      variants: [{ id: v1.id, sku: 'SKU-1', inventoryCount: 2, title: 'Hat' }],
    });
    expect(inv.outOfStock.count).toBe(1);
    expect(inv.stockValueCents).toBe(2000);
    expect(inv.byLocation).toEqual([
      {
        locationId: warehouse.id,
        name: 'Warehouse',
        code: 'WH',
        units: 2,
        stockValueCents: 2000,
      },
    ]);
  });

  it('getExportMetrics returns schedules, recent runs, and failure rate', async () => {
    const schedule = { label: 'Weekly', exportType: 'orders' };
    const [scheduled] = await insertRows(ScheduledExport, [
      { ...schedule, schedule: 'weekly' },
      { ...schedule, schedule: 'weekly' },
      { ...schedule, schedule: 'daily' },
    ]);
    const runs = [];
    for (let i = 0; i < 8; i += 1) {
      runs.push({
        exportType: 'orders',
        status: 'completed',
        createdAt: new Date(`2026-01-0${i + 1}T00:00:00.000Z`),
      });
    }
    await insertRows(ExportRun, [
      ...runs,
      {
        exportType: 'orders',
        status: 'failed',
        createdAt: new Date('2026-01-09T00:00:00.000Z'),
      },
      {
        scheduledExportId: scheduled.id,
        exportType: 'orders',
        status: 'failed',
        error: 'boom',
        fileContent: 'x',
        createdAt: new Date('2026-01-10T00:00:00.000Z'),
        completedAt: new Date('2026-01-10T00:01:00.000Z'),
      },
      {
        exportType: 'orders',
        status: 'failed',
        createdAt: IN_FEBRUARY,
      },
    ]);

    const result = await getExportMetrics({ ...JANUARY, limit: 1 });

    expect(result.schedules).toEqual([
      { exportType: 'orders', schedule: 'daily', count: 1 },
      { exportType: 'orders', schedule: 'weekly', count: 2 },
    ]);
    expect(result.recentRuns).toHaveLength(1);
    expectEqual(result.recentRuns[0], {
      id: match.any(String),
      scheduledExportId: null,
      exportType: 'orders',
      status: 'failed',
      rowCount: 0,
      error: null,
      createdAt: IN_FEBRUARY.toISOString(),
      completedAt: null,
      hasFileContent: false,
    });
    expect(result.failureRate).toEqual({ total: 10, failed: 2, rate: 20 });
  });

  it('loadAdminDashboardData returns KPI payload', async () => {
    const customer = await insertCustomer({ email: 'buyer@example.com' });
    const latest = await insertOrder({
      orderNumber: '1001',
      status: 'paid',
      totalCents: 2500,
      customerId: customer.id,
      createdAt: IN_FEBRUARY,
    });
    await insertOrder({
      status: 'confirmed',
      totalCents: 42500,
      createdAt: IN_JANUARY,
    });
    for (const status of ['pending', 'pending_payment', 'cancelled']) {
      await insertOrder({ status, totalCents: 9900, createdAt: IN_JANUARY });
    }
    const hoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    for (let i = 0; i < 3; i += 1) await insertCheckout(hoursAgo);
    await insertCheckout(new Date());
    await insertCheckout(hoursAgo, 'completed');
    await insertVariant({ inventoryTracked: true, inventoryCount: 4 });
    await insertVariant({ inventoryTracked: true, inventoryCount: 0 });
    await insertVariant({ inventoryTracked: true, inventoryCount: 5 });

    const data = await loadAdminDashboardData();

    expectEqual(data, {
      totalOrders: 5,
      totalRevenueCents: 45000,
      otherRevenue: [],
      abandonedCheckouts: 3,
      lowStockCount: 2,
      recentOrders: [
        match.objectContaining({
          id: latest.id,
          orderNumber: '1001',
          createdAt: IN_FEBRUARY.toISOString(),
          customer: { email: 'buyer@example.com' },
        }),
        ...Array(4).fill(match.objectContaining({ customer: null })),
      ],
    });
  });
});
