// app/core/orders/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Cart,
  CartLine,
  CheckoutSession,
  OrderLine,
  Refund,
  Return,
  ReturnLine,
  SalesChannel,
  Shipment,
  ShipmentLine,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  expectCalledWith,
  expectNotCalledWith,
  expectNthCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertOrder,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

// ---------------------------------------------------------------------------
// Mocks — collaborators of the order workflows, declared before imports
// ---------------------------------------------------------------------------

await mockModule('#/core/catalog/types/index.server.js', {
  expandBundleInventoryItems: fn(),
});
await mockModule('#/core/payments/index.server.js', {
  getProvider: fn(),
});
await mockModule(
  '#/core/settings/index.server.js',
  {
    getEnabledCurrencies: fn().mockResolvedValue(['USD', 'EUR']),
  },
  { actual: true }
);
await mockModule('#/core/discounts/index.server.js', {
  persistOrderDiscounts: fn(),
});
await mockModule('#/core/tax/index.server.js', {
  computeActiveTax: fn(),
});
await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    error: fn(),
    warn: fn(),
  },
});
await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});
await mockModule(
  '#/core/events/index.server.js',
  { emitBefore: fn() },
  { actual: true }
);
await mockModule('#/core/inventory/index.server.js', {
  decrementInventory: fn(),
  incrementInventory: fn(),
});
await mockModule('#/core/store-credit/index.server.js', {
  redeemStoreCredit: fn(),
});
await mockModule('#/core/gift-cards/index.server.js', {
  redeemGiftCard: fn(),
});
await mockModule('#/core/checkout/totals.server.js', {
  computeTotals: fn(),
});

const { expandBundleInventoryItems } =
  await import('#/core/catalog/types/index.server.js');
const { CHECKOUT_STEP } = await import('#/core/checkout/session.js');
const { computeTotals } = await import('#/core/checkout/totals.server.js');
const { persistOrderDiscounts } =
  await import('#/core/discounts/index.server.js');
const { emitBefore, HookAbortError } =
  await import('#/core/events/index.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { decrementInventory, incrementInventory } =
  await import('#/core/inventory/index.server.js');
const {
  placeOrder,
  getOrder,
  getOrderByOrderNumber,
  listOrders,
  loadOrdersAdminIndexData,
  loadOrderAdminDetailData,
  updateOrderStatus,
  transitionOrderStatus,
  updateOrderNotes,
  syncOrderFulfillmentStatus,
  cancelOrder,
  addShipment,
  markShipped,
  markDelivered,
  createRefund,
  registerPaymentEventHandlers,
  deriveFulfillmentStatus,
} = await import('#/core/orders/index.server.js');
const { getProvider } = await import('#/core/payments/index.server.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * A checkout session (saved checkout form) for a customer, on a USD cart with
 * one line: 2 × T-Shirt at 1000.
 *
 * @param {Partial<typeof CheckoutSession.$inferInsert>} [values]
 * @param {{ currency?: string }} [cartValues]
 */
async function insertCheckout(values = {}, { currency = 'USD' } = {}) {
  const customer = await insertCustomer({ email: 'test@example.com' });
  const variant = await insertVariant({ sku: 'TS-001' });
  const cart = await insertRow(Cart, {
    token: crypto.randomUUID(),
    currency,
    lockedAt: new Date(),
  });
  await insertRow(CartLine, {
    cartId: cart.id,
    variantId: variant.id,
    quantity: 2,
    priceCentsSnapshot: 1000,
    titleSnapshot: 'T-Shirt',
  });
  const session = await insertRow(CheckoutSession, {
    cartId: cart.id,
    customerId: customer.id,
    email: 'test@example.com',
    // The step `updateCheckoutSession` writes when the checkout form is saved.
    step: CHECKOUT_STEP,
    shippingAddressJson: '{"country":"US"}',
    shippingOptionJson: '{"id":"flat","priceCents":500}',
    ...values,
  });
  return { session, cart, customer, variant };
}

function defaultTotals(overrides = {}) {
  return {
    subtotalCents: 2000,
    discountCents: 0,
    shippingCents: 500,
    taxCents: 0,
    storeCreditCents: 0,
    giftCardCents: 0,
    totalCents: 2500,
    appliedDiscounts: [],
    primaryCouponCode: null,
    giftCardId: null,
    customerGroupIds: [],
    ...overrides,
  };
}

/**
 * An order with lines.
 *
 * @param {Partial<typeof import('#/libs/db/schema/index.server.js').Order.$inferInsert>} [values]
 * @param {Array<Partial<typeof OrderLine.$inferInsert>>} [lines]
 */
async function insertOrderWithLines(values = {}, lines = [{}]) {
  const order = await insertOrder(values);
  const rows = [];
  for (const line of lines) {
    rows.push(
      await insertRow(OrderLine, {
        orderId: order.id,
        title: 'T-Shirt',
        quantity: 1,
        priceCents: 1000,
        totalCents: 1000,
        ...line,
      })
    );
  }
  return { order, lines: rows };
}

/** @param {string} id */
function findOrder(id) {
  return db.query.order.findFirst({ where: { id }, with: { lines: true } });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  emitBefore.mockResolvedValue(undefined);
  computeTotals.mockResolvedValue(defaultTotals());
  expandBundleInventoryItems.mockImplementation((items) =>
    Promise.resolve(items)
  );
  incrementInventory.mockResolvedValue(undefined);
  decrementInventory.mockResolvedValue(undefined);
  persistOrderDiscounts.mockResolvedValue(undefined);
  queueEmit.mockResolvedValue(undefined);
});

// ---------------------------------------------------------------------------
// placeOrder
// ---------------------------------------------------------------------------

describe('placeOrder', () => {
  it('refuses carts in a currency the shop no longer accepts', async () => {
    const { session } = await insertCheckout({}, { currency: 'JPY' });

    await expect(placeOrder(session.id)).rejects.toThrow(
      'CART_CURRENCY_DISABLED'
    );
    expect(await db.query.order.findMany()).toEqual([]);
  });

  it('creates the order and its lines, clears the cart and completes the session', async () => {
    const { session, cart, customer, variant } = await insertCheckout();

    const order = await placeOrder(session.id, {
      paymentProvider: 'stripe',
      paymentIntentId: 'pi_123',
    });

    expect(await findOrder(order.id)).toMatchObject({
      customerId: customer.id,
      email: 'test@example.com',
      status: 'pending',
      currency: 'USD',
      subtotalCents: 2000,
      shippingCents: 500,
      totalCents: 2500,
      shippingAddressJson: '{"country":"US"}',
      paymentProvider: 'stripe',
      paymentIntentId: 'pi_123',
      lines: [
        {
          variantId: variant.id,
          title: 'T-Shirt',
          sku: 'TS-001',
          quantity: 2,
          priceCents: 1000,
          totalCents: 2000,
        },
      ],
    });
    expect(
      await db.query.cartLine.findMany({ where: { cartId: cart.id } })
    ).toEqual([]);
    const after = await db.query.cart.findFirst({ where: { id: cart.id } });
    expect(after?.lockedAt).toBeNull();
    expect(after?.expiresAt).toBeInstanceOf(Date);
    const completed = await db.query.checkoutSession.findFirst({
      where: { id: session.id },
    });
    expect(completed?.step).toBe('completed');
  });

  it('starts manual payments as pending_payment', async () => {
    const { session } = await insertCheckout({ paymentProvider: 'manual' });

    const order = await placeOrder(session.id);

    expect(order.status).toBe('pending_payment');
  });

  it('calls decrementInventory with the transaction', async () => {
    const { session, variant } = await insertCheckout();

    await placeOrder(session.id, { paymentProvider: 'stripe' });

    expect(decrementInventory).toHaveBeenCalledTimes(1);
    const [items, txArg] = decrementInventory.mock.calls[0].arguments;
    expect(items).toEqual([{ variantId: variant.id, quantity: 2 }]);
    expect(txArg).toBeDefined();
    expect(txArg).not.toBe(db);
    expect(typeof txArg.insert).toBe('function');
  });

  it('copies salesChannelId from checkout session onto the order', async () => {
    const channel = await insertRow(SalesChannel, {
      name: 'Web',
      handle: 'web',
    });
    const { session } = await insertCheckout({ salesChannelId: channel.id });

    const order = await placeOrder(session.id, {});

    expect(order.salesChannelId).toBe(channel.id);
  });

  it('emits order.created and checkout.completed after the transaction commits', async () => {
    const { session } = await insertCheckout();
    /** @type {Array<[string, boolean]>} */
    const seen = [];
    queueEmit.mockImplementation(async (event, payload) => {
      const committed = await db.query.order.findFirst({
        where: { id: payload.orderId },
      });
      seen.push([event, Boolean(committed)]);
    });

    const order = await placeOrder(session.id, {});

    expect(seen).toEqual([
      ['order.created', true],
      ['checkout.completed', true],
    ]);
    expectNthCalledWith(
      queueEmit,
      1,
      'order.created',
      match.objectContaining({
        orderId: order.id,
        orderNumber: order.orderNumber,
      })
    );
    expectNthCalledWith(
      queueEmit,
      2,
      'checkout.completed',
      match.objectContaining({
        checkoutSessionId: session.id,
        orderId: order.id,
      })
    );
  });

  it('throws CHECKOUT_SESSION_NOT_AT_REVIEW before the checkout form was saved', async () => {
    const { session } = await insertCheckout({ step: 'address' });

    await expect(placeOrder(session.id, {})).rejects.toThrow(
      'CHECKOUT_SESSION_NOT_AT_REVIEW'
    );
    expect(decrementInventory).not.toHaveBeenCalled();
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('returns the placed order when the checkout is placed again', async () => {
    const { session } = await insertCheckout();
    const order = await placeOrder(session.id);
    queueEmit.mockClear();

    expect((await placeOrder(session.id)).id).toBe(order.id);
    expect(await db.query.order.findMany()).toHaveLength(1);
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('throws CART_EMPTY for a cart without lines', async () => {
    const { session } = await insertCheckout();
    await db.delete(CartLine);

    await expect(placeOrder(session.id)).rejects.toThrow('CART_EMPTY');
    expect(await db.query.order.findMany()).toEqual([]);
  });

  it('computes new totals when the cart changes while they are computed', async () => {
    const { session } = await insertCheckout();
    let changes = 0;
    computeTotals.mockImplementation(async () => {
      // The second call is the one placement uses.
      if (++changes === 2) await db.update(CartLine).set({ quantity: 3 });
      return defaultTotals();
    });

    const order = await placeOrder(session.id);

    expect(computeTotals).toHaveBeenCalledTimes(3);
    expect((await findOrder(order.id)).lines[0].quantity).toBe(3);
  });

  it('gives up with CHECKOUT_CHANGED when the cart keeps changing', async () => {
    const { session } = await insertCheckout();
    let quantity = 2;
    computeTotals.mockImplementation(async () => {
      await db.update(CartLine).set({ quantity: ++quantity });
      return defaultTotals();
    });

    await expect(placeOrder(session.id)).rejects.toThrow('CHECKOUT_CHANGED');
    expect(await db.query.order.findMany()).toEqual([]);
    expect(await db.query.cartLine.findMany()).toHaveLength(1);
  });

  it('throws CHECKOUT_SESSION_NOT_FOUND when session does not exist', async () => {
    await expect(placeOrder('nonexistent', {})).rejects.toThrow(
      'CHECKOUT_SESSION_NOT_FOUND'
    );
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('rolls back every write when a step inside the transaction fails', async () => {
    const { session, cart } = await insertCheckout();
    decrementInventory.mockRejectedValue(new Error('INSUFFICIENT_INVENTORY'));

    await expect(placeOrder(session.id, {})).rejects.toThrow(
      'INSUFFICIENT_INVENTORY'
    );

    expect(await db.query.order.findMany()).toEqual([]);
    expect(
      await db.query.cartLine.findMany({ where: { cartId: cart.id } })
    ).toHaveLength(1);
  });

  it('persists order discounts inside the transaction when promotions apply', async () => {
    const { session } = await insertCheckout({ couponCode: 'SAVE10' });
    const applied = [
      {
        discountId: 'disc_1',
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        discountCents: 200,
      },
    ];
    computeTotals.mockResolvedValue(
      defaultTotals({
        discountCents: 200,
        appliedDiscounts: applied,
        primaryCouponCode: 'SAVE10',
        totalCents: 2300,
      })
    );

    const order = await placeOrder(session.id, {});

    expectCalledWith(
      computeTotals,
      match.objectContaining({ couponCode: 'SAVE10' })
    );
    expect(persistOrderDiscounts).toHaveBeenCalledTimes(1);
    const [orderId, discounts, txArg] =
      persistOrderDiscounts.mock.calls[0].arguments;
    expect(orderId).toBe(order.id);
    expect(discounts).toEqual(applied);
    expect(txArg).not.toBe(db);
    expect(order).toMatchObject({
      couponCode: 'SAVE10',
      discountCents: 200,
      totalCents: 2300,
    });
  });

  it('uses totals from computeTotals including taxCents', async () => {
    const { session, customer } = await insertCheckout({
      shippingAddressJson: '{"country":"AU"}',
    });
    computeTotals.mockResolvedValue(
      defaultTotals({ taxCents: 200, totalCents: 2700 })
    );

    const order = await placeOrder(session.id, {});

    expectCalledWith(
      computeTotals,
      match.objectContaining({
        shippingAddress: { country: 'AU' },
        customerId: customer.id,
      })
    );
    expect(order.taxCents).toBe(200);
    expect(order.totalCents).toBe(2700);
  });

  it('stores an empty shipping address when the session has none', async () => {
    const { session } = await insertCheckout({
      shippingAddressJson: null,
      shippingOptionJson: null,
    });
    computeTotals.mockResolvedValue(
      defaultTotals({ shippingCents: 0, taxCents: 0 })
    );

    const order = await placeOrder(session.id, {});

    expect(order).toMatchObject({
      shippingAddressJson: '{}',
      shippingCents: 0,
      taxCents: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

describe('getOrder', () => {
  it('loads the order with lines, shipments, refunds, returns and customer', async () => {
    const customer = await insertCustomer({
      email: 'buyer@example.com',
      name: 'Buyer',
    });
    const {
      order,
      lines: [line],
    } = await insertOrderWithLines({ customerId: customer.id });
    const shipment = await insertRow(Shipment, { orderId: order.id });
    await insertRow(ShipmentLine, {
      shipmentId: shipment.id,
      orderLineId: line.id,
      quantity: 1,
    });
    await insertRow(Refund, { orderId: order.id, amountCents: 100 });
    const ret = await insertRow(Return, { orderId: order.id });
    await insertRow(ReturnLine, {
      returnId: ret.id,
      orderLineId: line.id,
      quantity: 1,
    });

    const result = await getOrder(order.id);

    expect(result).toMatchObject({
      id: order.id,
      customer: { email: 'buyer@example.com', name: 'Buyer' },
      lines: [{ id: line.id }],
      shipments: [{ id: shipment.id, lines: [{ orderLine: { id: line.id } }] }],
      refunds: [{ amountCents: 100 }],
      returns: [{ id: ret.id, lines: [{ orderLine: { title: 'T-Shirt' } }] }],
    });

    const detail = await loadOrderAdminDetailData(order.id);
    expect(detail?.returns[0].lines[0].title).toBe('T-Shirt');
    expect(detail?.shipments).toHaveLength(1);
  });

  it('returns null for unknown orders', async () => {
    expect(await getOrder('missing')).toBeNull();
    expect(await loadOrderAdminDetailData('missing')).toBeNull();
  });
});

describe('listOrders', () => {
  it('lists orders with lines, newest first, filtered by customerId', async () => {
    const customer = await insertCustomer();
    const { order: older } = await insertOrderWithLines({
      customerId: customer.id,
      createdAt: new Date('2026-01-01'),
    });
    const { order: newer } = await insertOrderWithLines({
      customerId: customer.id,
      createdAt: new Date('2026-01-02'),
    });
    await insertOrder();

    const result = await listOrders({
      customerId: customer.id,
      page: 1,
      limit: 1,
    });

    expect(result).toMatchObject({
      total: 2,
      page: 1,
      limit: 1,
      totalPages: 2,
    });
    expect(result.orders.map((order) => order.id)).toEqual([newer.id]);
    expect(result.orders[0].lines).toHaveLength(1);

    const next = await listOrders({
      customerId: customer.id,
      page: 2,
      limit: 1,
    });
    expect(next.orders.map((order) => order.id)).toEqual([older.id]);
  });

  it('filters by status and searches order number and email', async () => {
    await insertOrder({ orderNumber: 'ORD-1', status: 'paid' });
    await insertOrder({
      orderNumber: 'ORD-2',
      email: 'Anna@Example.com',
      status: 'paid',
    });
    await insertOrder({ orderNumber: 'ORD-3', status: 'pending' });

    const paid = await listOrders({ status: 'paid' });
    const search = await listOrders({ q: 'Anna@Example' });
    const lowerCase = await listOrders({ q: 'anna@example' });
    const all = await listOrders({ status: 'all', q: 'ORD-' });

    expect(paid.total).toBe(2);
    expect(search.orders.map((order) => order.orderNumber)).toEqual(['ORD-2']);
    expect(lowerCase.orders.map((order) => order.orderNumber)).toEqual([
      'ORD-2',
    ]);
    expect(all.total).toBe(3);
  });
});

describe('loadOrdersAdminIndexData', () => {
  it('returns rows and status counts for the filters', async () => {
    await insertOrder({ orderNumber: 'A-1', status: 'pending' });
    await insertOrder({ orderNumber: 'A-2', status: 'pending_payment' });
    await insertOrder({ orderNumber: 'A-3', status: 'paid' });
    await insertOrder({ orderNumber: 'A-4', status: 'fulfilled' });
    await insertOrder({ orderNumber: 'B-1', status: 'paid' });

    const data = await loadOrdersAdminIndexData(
      new Request('http://shop.test/admin/orders?q=A-'),
      { pageSize: 3 }
    );

    expect(data).toMatchObject({
      total: 4,
      pendingCount: 2,
      paidCount: 1,
      fulfilledCount: 1,
      page: 1,
      pageSize: 3,
      totalPages: 2,
      q: 'A-',
      status: 'all',
    });
    expect(data.rows).toHaveLength(3);
    expect(typeof data.rows[0].createdAt).toBe('string');
  });

  it('counts every status in the cards when the list is filtered by one', async () => {
    await insertOrder({ orderNumber: 'A-1', status: 'pending' });
    await insertOrder({ orderNumber: 'A-2', status: 'paid' });
    await insertOrder({ orderNumber: 'A-3', status: 'paid' });
    await insertOrder({ orderNumber: 'A-4', status: 'fulfilled' });
    await insertOrder({ orderNumber: 'B-1', status: 'paid' });

    const data = await loadOrdersAdminIndexData(
      new Request('http://shop.test/admin/orders?q=A-&status=fulfilled')
    );

    expect(data).toMatchObject({
      total: 1,
      pendingCount: 1,
      paidCount: 2,
      fulfilledCount: 1,
      status: 'fulfilled',
    });
    expect(data.rows.map((row) => row.orderNumber)).toEqual(['A-4']);
  });
});

describe('getOrderByOrderNumber', () => {
  it('loads order with lines by public order number', async () => {
    const { order } = await insertOrderWithLines({ orderNumber: 'ORD-123' });

    const found = await getOrderByOrderNumber(' ORD-123 ');

    expect(found?.id).toBe(order.id);
    expect(found?.lines).toHaveLength(1);
    expect(await getOrderByOrderNumber('ORD-999')).toBeNull();
  });

  it('returns null for blank order number', async () => {
    expect(await getOrderByOrderNumber('')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Status and notes
// ---------------------------------------------------------------------------

describe('updateOrderStatus', () => {
  it('throws INVALID_ORDER_STATUS for unknown status values', async () => {
    const order = await insertOrder({ status: 'pending' });

    await expect(updateOrderStatus(order.id, 'shipped')).rejects.toThrow(
      'INVALID_ORDER_STATUS'
    );
    await expect(updateOrderStatus(order.id, 'unknown')).rejects.toThrow(
      'INVALID_ORDER_STATUS'
    );
    expect((await findOrder(order.id))?.status).toBe('pending');
  });

  it('updates the status and emits order.updated when it changes', async () => {
    const order = await insertOrder({ status: 'pending' });

    const updated = await updateOrderStatus(order.id, 'confirmed');

    expect(updated.status).toBe('confirmed');
    expect((await findOrder(order.id))?.status).toBe('confirmed');
    expect(queueEmit).toHaveBeenCalledWith('order.updated', {
      orderId: order.id,
      previousStatus: 'pending',
      status: 'confirmed',
    });
  });

  it('does not emit order.updated when the status is unchanged', async () => {
    const order = await insertOrder({ status: 'confirmed' });

    await updateOrderStatus(order.id, 'confirmed');

    expectNotCalledWith(queueEmit, 'order.updated', match.anything());
  });

  it('fails for unknown orders', async () => {
    await expect(updateOrderStatus('missing', 'paid')).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
  });

  for (const status of [
    'pending',
    'pending_payment',
    'confirmed',
    'paid',
    'fulfilled',
    'cancelled',
    'refunded',
  ]) {
    it(`accepts valid status: ${status}`, async () => {
      const order = await insertOrder({ status: 'pending' });
      await updateOrderStatus(order.id, status);
      expect((await findOrder(order.id))?.status).toBe(status);
    });
  }
});

describe('transitionOrderStatus', () => {
  it('rejects disallowed transitions', async () => {
    const order = await insertOrder({ status: 'pending' });

    await expect(transitionOrderStatus(order.id, 'fulfilled')).rejects.toThrow(
      'Invalid status transition.'
    );
    expect((await findOrder(order.id))?.status).toBe('pending');
  });

  it('applies allowed admin transitions', async () => {
    const order = await insertOrder({ status: 'pending' });

    await transitionOrderStatus(order.id, 'paid');

    expect((await findOrder(order.id))?.status).toBe('paid');
  });

  it('answers NOT_FOUND for unknown orders', async () => {
    await expect(
      transitionOrderStatus('missing', 'paid')
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('updateOrderNotes', () => {
  it('persists notes on the order', async () => {
    const order = await insertOrder();

    const updated = await updateOrderNotes(order.id, 'Rush');

    expect(updated.notes).toBe('Rush');
    expect((await findOrder(order.id))?.notes).toBe('Rush');
  });
});

// ---------------------------------------------------------------------------
// Shipments
// ---------------------------------------------------------------------------

describe('addShipment', () => {
  it('calls emitBefore, then creates the shipment with its lines', async () => {
    const {
      order,
      lines: [line],
    } = await insertOrderWithLines({}, [{ quantity: 2 }]);
    emitBefore.mockImplementation(async () => {
      expect(await db.$count(Shipment)).toBe(0);
    });
    const data = {
      carrier: 'USPS',
      trackingNumber: 'TRK123',
      lines: [{ orderLineId: line.id, quantity: 1 }],
    };

    const shipment = await addShipment(order.id, data);

    expectCalledWith(
      emitBefore,
      'shipment.create',
      match.objectContaining({ orderId: order.id, data })
    );
    expect(shipment).toMatchObject({
      orderId: order.id,
      carrier: 'USPS',
      trackingNumber: 'TRK123',
      lines: [{ quantity: 1, orderLine: { id: line.id } }],
    });
    expect(queueEmit).toHaveBeenCalledWith('shipment.created', {
      shipmentId: shipment.id,
      orderId: order.id,
    });
  });

  it('rejects quantities beyond what remains unfulfilled', async () => {
    const {
      order,
      lines: [line],
    } = await insertOrderWithLines({}, [{ quantity: 2, fulfilledQuantity: 1 }]);

    await expect(
      addShipment(order.id, { lines: [{ orderLineId: line.id, quantity: 2 }] })
    ).rejects.toThrow('INVALID_SHIPMENT_QUANTITY');
    await expect(
      addShipment(order.id, { lines: [{ orderLineId: 'other', quantity: 1 }] })
    ).rejects.toThrow('INVALID_ORDER_LINE');
    expect(await db.$count(Shipment)).toBe(0);
  });

  it('does not write shipment rows when a before-hook vetoes', async () => {
    const { order } = await insertOrderWithLines();
    emitBefore.mockRejectedValue(
      new HookAbortError('Blocked', { code: 'FRAUD_HOLD' })
    );

    await expect(
      addShipment(order.id, { carrier: 'USPS' })
    ).rejects.toBeInstanceOf(HookAbortError);

    expect(await db.$count(Shipment)).toBe(0);
    expect(queueEmit).not.toHaveBeenCalled();
  });
});

describe('markShipped', () => {
  it('ships every unfulfilled line of a shipment without lines, then fulfills the order', async () => {
    const {
      order,
      lines: [a, b],
    } = await insertOrderWithLines({ status: 'paid' }, [
      { quantity: 2 },
      { quantity: 1 },
    ]);
    const shipment = await insertRow(Shipment, { orderId: order.id });

    const updated = await markShipped(shipment.id, {
      carrier: 'FedEx',
      trackingNumber: 'TRK456',
    });

    expect(updated).toMatchObject({
      status: 'shipped',
      carrier: 'FedEx',
      trackingNumber: 'TRK456',
    });
    expect(updated.shippedAt).toBeInstanceOf(Date);
    const after = await findOrder(order.id);
    expect(after?.status).toBe('fulfilled');
    expect(
      Object.fromEntries(
        (after?.lines ?? []).map((l) => [l.id, l.fulfilledQuantity])
      )
    ).toEqual({ [a.id]: 2, [b.id]: 1 });
    expect(
      await db.query.shipmentLine.findMany({
        where: { shipmentId: shipment.id },
      })
    ).toHaveLength(2);
    expectCalledWith(
      queueEmit,
      'shipment.shipped',
      match.objectContaining({
        shipmentId: shipment.id,
        orderId: order.id,
        carrier: 'FedEx',
      })
    );
    expect(queueEmit).toHaveBeenCalledWith('order.fulfilled', {
      orderId: order.id,
      status: 'fulfilled',
    });
  });

  it('ships only the lines of the shipment', async () => {
    const {
      order,
      lines: [a, b],
    } = await insertOrderWithLines({ status: 'paid' }, [
      { quantity: 2 },
      { quantity: 1 },
    ]);
    const shipment = await insertRow(Shipment, { orderId: order.id });
    await insertRow(ShipmentLine, {
      shipmentId: shipment.id,
      orderLineId: a.id,
      quantity: 1,
    });

    await markShipped(shipment.id);

    const after = await findOrder(order.id);
    expect(after?.status).toBe('paid');
    expect(
      Object.fromEntries(
        (after?.lines ?? []).map((l) => [l.id, l.fulfilledQuantity])
      )
    ).toEqual({ [a.id]: 1, [b.id]: 0 });
  });

  it('does not update shipment rows when a before-hook vetoes', async () => {
    const { order } = await insertOrderWithLines();
    const shipment = await insertRow(Shipment, { orderId: order.id });
    emitBefore.mockRejectedValue(
      new HookAbortError('Blocked', { code: 'FRAUD_HOLD' })
    );

    await expect(
      markShipped(shipment.id, { carrier: 'FedEx' })
    ).rejects.toBeInstanceOf(HookAbortError);

    const unchanged = await db.query.shipment.findFirst({
      where: { id: shipment.id },
    });
    expect(unchanged?.status).toBe('pending');
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('throws SHIPMENT_NOT_FOUND for unknown shipments', async () => {
    await expect(markShipped('missing')).rejects.toThrow('SHIPMENT_NOT_FOUND');
  });
});

describe('markDelivered', () => {
  it('sets status to delivered and emits shipment.delivered', async () => {
    const order = await insertOrder();
    const shipment = await insertRow(Shipment, {
      orderId: order.id,
      status: 'shipped',
    });

    const updated = await markDelivered(shipment.id);

    expect(updated.status).toBe('delivered');
    expect(updated.deliveredAt).toBeInstanceOf(Date);
    expect(queueEmit).toHaveBeenCalledWith('shipment.delivered', {
      shipmentId: shipment.id,
      orderId: order.id,
    });
  });
});

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

describe('createRefund', () => {
  beforeEach(() => {
    getProvider.mockReset();
  });

  it('creates the refund, restores inventory and emits payment.refunded', async () => {
    const [v1, v2] = [await insertVariant(), await insertVariant()];
    const { order } = await insertOrderWithLines({ status: 'paid' }, [
      { variantId: v1.id, quantity: 2 },
      { variantId: v2.id, quantity: 1 },
    ]);

    const refund = await createRefund(order.id, {
      amountCents: 1000,
      reason: 'Customer request',
    });

    expect(refund).toMatchObject({
      orderId: order.id,
      amountCents: 1000,
      reason: 'Customer request',
      status: 'succeeded',
      providerRefundId: null,
    });
    expect(incrementInventory.mock.calls[0].arguments[0]).toEqual([
      { variantId: v1.id, quantity: 2 },
      { variantId: v2.id, quantity: 1 },
    ]);
    expect(queueEmit).toHaveBeenCalledWith('payment.refunded', {
      refundId: refund.id,
      orderId: order.id,
      amountCents: 1000,
    });
  });

  it('skips incrementInventory when order has no lines with variantId', async () => {
    const { order } = await insertOrderWithLines({ status: 'paid' }, [
      { variantId: null },
    ]);

    await createRefund(order.id, { amountCents: 1000 });

    expect(incrementInventory).not.toHaveBeenCalled();
  });

  it('calls the payment provider when paymentIntentId is present', async () => {
    const order = await insertOrder({
      status: 'paid',
      paymentProvider: 'stripe',
      paymentIntentId: 'pi_123',
    });
    const createRefundFn = fn().mockResolvedValue({
      refundId: 're_psp_1',
      status: 'succeeded',
    });
    getProvider.mockReturnValue({ createRefund: createRefundFn });

    const refund = await createRefund(order.id, {
      amountCents: 500,
      reason: 'Return',
    });

    expect(createRefundFn).toHaveBeenCalledWith({
      paymentIntentId: 'pi_123',
      amountCents: 500,
      reason: 'Return',
      currency: 'USD',
      idempotencyKey: `refund-${refund.id}`,
    });
    expect(refund.providerRefundId).toBe('re_psp_1');
  });

  it('throws ORDER_NOT_FOUND for unknown orders', async () => {
    await expect(createRefund('missing', { amountCents: 1 })).rejects.toThrow(
      'ORDER_NOT_FOUND'
    );
  });
});

// ---------------------------------------------------------------------------
// Cancellation and payment events
// ---------------------------------------------------------------------------

describe('cancelOrder', () => {
  it('restores inventory and marks order cancelled', async () => {
    const variant = await insertVariant();
    const { order } = await insertOrderWithLines(
      { orderNumber: 'ORD-123', status: 'pending' },
      [{ variantId: variant.id, quantity: 3 }]
    );

    const updated = await cancelOrder(order.id);

    expect(incrementInventory.mock.calls[0].arguments[0]).toEqual([
      { variantId: variant.id, quantity: 3 },
    ]);
    expect(updated.status).toBe('cancelled');
    expect(queueEmit).toHaveBeenCalledWith('order.cancelled', {
      orderId: order.id,
      orderNumber: 'ORD-123',
    });
  });

  it('throws ORDER_NOT_FOUND when order does not exist', async () => {
    await expect(cancelOrder('nonexistent')).rejects.toThrow('ORDER_NOT_FOUND');
    expect(incrementInventory).not.toHaveBeenCalled();
  });
});

describe('registerPaymentEventHandlers', () => {
  /** @returns {Record<string, Function>} */
  function register() {
    const handlers = {};
    const on = fn((event, handler) => {
      handlers[event] = handler;
    });
    registerPaymentEventHandlers({ on });
    expectCalledWith(on, 'payment.succeeded', match.any(Function));
    expectCalledWith(on, 'payment.failed', match.any(Function));
    return handlers;
  }

  it('payment.succeeded confirms the order', async () => {
    const order = await insertOrder({ status: 'pending' });

    await register()['payment.succeeded']({ orderId: order.id });

    expect((await findOrder(order.id))?.status).toBe('confirmed');
    expectCalledWith(
      queueEmit,
      'order.confirmed',
      match.objectContaining({ orderId: order.id })
    );
  });

  it('payment.succeeded stores the payment id refunds need', async () => {
    const order = await insertOrder({
      status: 'pending',
      totalCents: 2500,
      currency: 'USD',
    });

    await register()['payment.succeeded']({
      orderId: order.id,
      amount: 2500,
      currency: 'USD',
      paymentIntentId: 'pi_9',
    });

    expect(await findOrder(order.id)).toMatchObject({
      status: 'confirmed',
      paymentIntentId: 'pi_9',
    });
  });

  for (const [name, payment] of [
    ['a lower amount', { amount: 100, currency: 'USD' }],
    ['another currency', { amount: 2500, currency: 'JPY' }],
  ]) {
    it(`payment.succeeded does not confirm ${name}`, async () => {
      const order = await insertOrder({
        status: 'pending',
        totalCents: 2500,
        currency: 'USD',
      });

      await register()['payment.succeeded']({
        orderId: order.id,
        paymentIntentId: 'pi_9',
        ...payment,
      });

      // The payment id stays, so the merchant can refund the money.
      expect(await findOrder(order.id)).toMatchObject({
        status: 'pending',
        paymentIntentId: 'pi_9',
      });
      expect(queueEmit).not.toHaveBeenCalled();
    });
  }

  it('compares amounts at the precision the provider charges', async () => {
    const order = await insertOrder({
      status: 'pending',
      totalCents: 100150,
      currency: 'JPY',
    });

    await register()['payment.succeeded']({
      orderId: order.id,
      amount: 100200,
      currency: 'JPY',
    });

    expect((await findOrder(order.id))?.status).toBe('confirmed');
  });

  it('payment.succeeded confirms an order once', async () => {
    const order = await insertOrder({ status: 'pending' });
    const handler = register()['payment.succeeded'];

    await Promise.all([
      handler({ orderId: order.id }),
      handler({ orderId: order.id }),
    ]);

    const confirmations = queueEmit.mock.calls.filter(
      (call) => call.arguments[0] === 'order.confirmed'
    );
    expect(confirmations).toHaveLength(1);
  });

  for (const status of ['cancelled', 'fulfilled', 'refunded', 'paid']) {
    it(`payment.succeeded leaves a ${status} order as it is`, async () => {
      const order = await insertOrder({ status });

      await register()['payment.succeeded']({ orderId: order.id });

      expect((await findOrder(order.id))?.status).toBe(status);
      expect(queueEmit).not.toHaveBeenCalled();
    });
  }

  for (const status of ['confirmed', 'paid', 'fulfilled', 'cancelled']) {
    it(`payment.failed leaves a ${status} order as it is`, async () => {
      const variant = await insertVariant();
      const { order } = await insertOrderWithLines({ status }, [
        { variantId: variant.id },
      ]);

      await register()['payment.failed']({ orderId: order.id });

      expect((await findOrder(order.id))?.status).toBe(status);
      expect(incrementInventory).not.toHaveBeenCalled();
    });
  }

  it('payment.succeeded is a no-op when orderId is missing', async () => {
    await register()['payment.succeeded']({});

    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('payment.failed cancels the order (restores inventory)', async () => {
    const variant = await insertVariant();
    const { order } = await insertOrderWithLines({ status: 'pending' }, [
      { variantId: variant.id },
    ]);

    await register()['payment.failed']({ orderId: order.id });

    expect(incrementInventory).toHaveBeenCalled();
    expect((await findOrder(order.id))?.status).toBe('cancelled');
  });
});

// ---------------------------------------------------------------------------
// Fulfillment status
// ---------------------------------------------------------------------------

describe('deriveFulfillmentStatus', () => {
  it('returns unfulfilled when nothing shipped', () => {
    expect(
      deriveFulfillmentStatus([{ quantity: 2, fulfilledQuantity: 0 }])
    ).toBe('unfulfilled');
  });

  it('returns partial when partially shipped', () => {
    expect(
      deriveFulfillmentStatus([{ quantity: 2, fulfilledQuantity: 1 }])
    ).toBe('partial');
  });

  it('returns fulfilled when all shipped', () => {
    expect(
      deriveFulfillmentStatus([{ quantity: 2, fulfilledQuantity: 2 }])
    ).toBe('fulfilled');
  });
});

describe('syncOrderFulfillmentStatus', () => {
  it('fulfills a confirmed order whose lines all shipped', async () => {
    const { order } = await insertOrderWithLines({ status: 'confirmed' }, [
      { quantity: 2, fulfilledQuantity: 2 },
    ]);

    await syncOrderFulfillmentStatus(order.id);

    expect((await findOrder(order.id))?.status).toBe('fulfilled');
    expect(queueEmit).toHaveBeenCalledWith('order.fulfilled', {
      orderId: order.id,
      status: 'fulfilled',
    });
  });

  it('leaves partially shipped orders alone', async () => {
    const { order } = await insertOrderWithLines({ status: 'paid' }, [
      { quantity: 2, fulfilledQuantity: 1 },
    ]);

    await syncOrderFulfillmentStatus(order.id);

    expect((await findOrder(order.id))?.status).toBe('paid');
    expect(queueEmit).not.toHaveBeenCalled();
  });
});
