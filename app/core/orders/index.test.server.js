// app/core/orders/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  expectCalledWith,
  expectNotCalledWith,
  expectNthCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

// ---------------------------------------------------------------------------
// Mocks — must be declared before imports
// ---------------------------------------------------------------------------

await mockModule('#/libs/prisma.server.js', {
  default: {
    checkoutSession: {
      findUnique: fn(),
      update: fn(),
    },
    order: {
      create: fn(),
      findUnique: fn(),
      findFirst: fn(),
      findMany: fn(),
      count: fn(),
      update: fn(),
    },
    shipment: {
      create: fn(),
      update: fn(),
      findUnique: fn(),
    },
    shipmentLine: {
      create: fn(),
    },
    orderLine: {
      create: fn(),
      update: fn(),
    },
    cartLine: {
      deleteMany: fn(),
    },
    cart: {
      update: fn(),
    },
    discount: {
      update: fn(),
    },
    refund: {
      create: fn(),
    },
    $transaction: fn(),
  },
});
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

const { default: prisma } = await import('#/libs/prisma.server.js');
const { expandBundleInventoryItems } =
  await import('#/core/catalog/types/index.server.js');
const { CHECKOUT_STEP } = await import('#/core/checkout/session.js');
const { computeTotals } = await import('#/core/checkout/totals.server.js');
const { persistOrderDiscounts } =
  await import('#/core/discounts/index.server.js');
const { emitBefore } = await import('#/core/events/index.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { decrementInventory, incrementInventory } =
  await import('#/core/inventory/index.server.js');
const {
  placeOrder,
  getOrder,
  getOrderByOrderNumber,
  listOrders,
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
// Imports (after mocks)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCheckoutSession(overrides = {}) {
  return {
    id: 'sess_1',
    cartId: 'cart_1',
    customerId: 'cust_1',
    email: 'test@example.com',
    // The step `updateCheckoutSession` writes when the checkout form is saved.
    step: CHECKOUT_STEP,
    couponCode: null,
    shippingAddressJson: '{"country":"US"}',
    billingAddressJson: null,
    shippingOptionJson: '{"id":"flat","priceCents":500}',
    cart: {
      id: 'cart_1',
      currency: 'USD',
      lines: [
        {
          id: 'line_1',
          variantId: 'var_1',
          quantity: 2,
          priceCentsSnapshot: 1000,
          titleSnapshot: 'T-Shirt',
          variant: { sku: 'TS-001' },
        },
      ],
    },
    ...overrides,
  };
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

function makeOrder(overrides = {}) {
  return {
    id: 'order_1',
    orderNumber: 'ORD-123',
    customerId: 'cust_1',
    email: 'test@example.com',
    totalCents: 2000,
    currency: 'USD',
    status: 'pending',
    ...overrides,
  };
}

/**
 * Set up $transaction to execute the callback with a tx client that mirrors
 * the relevant prisma mocks, plus captures the tx reference.
 */
function setupTransaction(capturedTx = {}) {
  prisma.$transaction.mockImplementation(async (fn) => {
    // Build a tx client that proxies to the same mocks
    const tx = {
      checkoutSession: prisma.checkoutSession,
      order: prisma.order,
      orderLine: prisma.orderLine,
      cartLine: prisma.cartLine,
      cart: prisma.cart,
      discount: prisma.discount,
    };
    Object.assign(capturedTx, tx);
    return fn(tx);
  });
}

beforeEach(() => {
  clearAllMocks();
  emitBefore.mockResolvedValue(undefined);
  computeTotals.mockResolvedValue(defaultTotals());
  expandBundleInventoryItems.mockImplementation((items) =>
    Promise.resolve(items)
  );
  incrementInventory.mockResolvedValue(undefined);
  persistOrderDiscounts.mockResolvedValue(undefined);
});

// ---------------------------------------------------------------------------
// placeOrder — happy path (decrementInventory receives tx)
// ---------------------------------------------------------------------------

describe('placeOrder', () => {
  it('refuses carts in a currency the shop no longer accepts', async () => {
    const session = makeCheckoutSession();
    prisma.checkoutSession.findUnique.mockResolvedValue({
      ...session,
      cart: { ...session.cart, currency: 'JPY' },
    });

    await expect(placeOrder('sess_1')).rejects.toThrow(
      'CART_CURRENCY_DISABLED'
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('calls decrementInventory with the tx client', async () => {
    const session = makeCheckoutSession();
    const order = makeOrder();
    const capturedTx = {};

    setupTransaction(capturedTx);

    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({ count: 1 });
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);

    await placeOrder('sess_1', {
      paymentProvider: 'stripe',
      paymentIntentId: 'pi_123',
    });

    expect(decrementInventory).toHaveBeenCalledTimes(1);
    // Verify tx was passed — second argument must be the tx client (not undefined)
    const [, txArg] = decrementInventory.mock.calls[0].arguments;
    expect(txArg).toBeDefined();
    // txArg must be the tx client, not undefined or the global prisma client
    // Verify it carries the same mock references as our captured tx
    expect(txArg.order).toBe(capturedTx.order);
    expect(txArg.checkoutSession).toBe(capturedTx.checkoutSession);
  });

  it('copies salesChannelId from checkout session onto the order', async () => {
    const session = makeCheckoutSession({ salesChannelId: 'ch_1' });
    const order = makeOrder({ salesChannelId: 'ch_1' });

    setupTransaction();

    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);

    await placeOrder('sess_1', {});

    expectCalledWith(prisma.order.create, {
      data: match.objectContaining({ salesChannelId: 'ch_1' }),
    });
  });

  it('emits order.created after the transaction commits', async () => {
    const session = makeCheckoutSession();
    const order = makeOrder();
    const emitCallOrder = [];

    setupTransaction();

    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);

    // Track call order: $transaction vs queueEmit
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        checkoutSession: prisma.checkoutSession,
        order: prisma.order,
        orderLine: prisma.orderLine,
        cartLine: prisma.cartLine,
        cart: prisma.cart,
        discount: prisma.discount,
      };
      emitCallOrder.push('transaction');
      const result = await fn(tx);
      return result;
    });

    queueEmit.mockImplementation(async () => {
      emitCallOrder.push('queueEmit');
    });

    await placeOrder('sess_1', {});

    expectCalledWith(
      queueEmit,
      'order.created',
      match.objectContaining({
        orderId: order.id,
        orderNumber: order.orderNumber,
      })
    );
    // both post-order events must fire only after the transaction commits
    expect(emitCallOrder).toEqual(['transaction', 'queueEmit', 'queueEmit']);
  });

  it('emits checkout.completed after placing the order', async () => {
    const session = makeCheckoutSession();
    const order = makeOrder();

    setupTransaction();

    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);

    await placeOrder('sess_1', {});

    expectNthCalledWith(
      queueEmit,
      1,
      'order.created',
      match.objectContaining({
        orderId: 'order_1',
        orderNumber: 'ORD-123',
      })
    );
    expectNthCalledWith(
      queueEmit,
      2,
      'checkout.completed',
      match.objectContaining({
        checkoutSessionId: 'sess_1',
        orderId: 'order_1',
        orderNumber: 'ORD-123',
      })
    );
  });

  it('throws CHECKOUT_SESSION_NOT_AT_REVIEW before the checkout form was saved', async () => {
    setupTransaction();
    prisma.checkoutSession.findUnique.mockResolvedValue(
      makeCheckoutSession({ step: 'address' })
    );

    await expect(placeOrder('sess_1', {})).rejects.toThrow(
      'CHECKOUT_SESSION_NOT_AT_REVIEW'
    );
    expect(decrementInventory).not.toHaveBeenCalled();
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('throws CHECKOUT_SESSION_NOT_FOUND when session does not exist', async () => {
    setupTransaction();
    prisma.checkoutSession.findUnique.mockResolvedValue(null);

    await expect(placeOrder('nonexistent', {})).rejects.toThrow(
      'CHECKOUT_SESSION_NOT_FOUND'
    );
    expect(queueEmit).not.toHaveBeenCalled();
  });

  it('persists order discounts inside the transaction when promotions apply', async () => {
    const session = makeCheckoutSession({ couponCode: 'SAVE10' });
    const order = makeOrder();
    const applied = [
      {
        discountId: 'disc_1',
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        discountCents: 200,
      },
    ];

    setupTransaction();

    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    computeTotals.mockResolvedValue(
      defaultTotals({
        discountCents: 200,
        appliedDiscounts: applied,
        primaryCouponCode: 'SAVE10',
        totalCents: 2300,
      })
    );
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);

    await placeOrder('sess_1', {});

    expectCalledWith(
      computeTotals,
      match.objectContaining({ couponCode: 'SAVE10' })
    );
    expectCalledWith(
      persistOrderDiscounts,
      order.id,
      applied,
      match.any(Object)
    );
  });

  it('creates order with correct subtotal from cart line snapshots', async () => {
    const session = makeCheckoutSession();
    // line: quantity=2, priceCentsSnapshot=1000 → subtotal=2000; shippingCents=500 → total=2500
    const order = makeOrder({ subtotalCents: 2000, totalCents: 2500 });

    setupTransaction();
    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);

    await placeOrder('sess_1', {});

    expectCalledWith(
      prisma.order.create,
      match.objectContaining({
        data: match.objectContaining({
          subtotalCents: 2000,
          shippingCents: 500,
          currency: 'USD',
        }),
      })
    );
  });
});

// ---------------------------------------------------------------------------
// getOrder
// ---------------------------------------------------------------------------

describe('getOrder', () => {
  it('fetches order by id with admin detail relations', async () => {
    const order = { ...makeOrder(), lines: [], shipments: [], refunds: [] };
    prisma.order.findUnique.mockResolvedValue(order);

    const result = await getOrder('order_1');

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      include: {
        lines: { orderBy: { createdAt: 'asc' } },
        shipments: {
          orderBy: { createdAt: 'asc' },
          include: { lines: { include: { orderLine: true } } },
        },
        refunds: { orderBy: { createdAt: 'asc' } },
        returns: {
          orderBy: { createdAt: 'asc' },
          include: { lines: { include: { orderLine: true } } },
        },
        customer: { select: { email: true, name: true } },
      },
    });
    expect(result).toEqual(order);
  });
});

// ---------------------------------------------------------------------------
// listOrders
// ---------------------------------------------------------------------------

describe('listOrders', () => {
  it('lists orders with lines, newest first, filtered by customerId', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    const result = await listOrders({
      customerId: 'cust_1',
      page: 1,
      limit: 10,
    });

    expect(result).toEqual({
      orders: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expectCalledWith(
      prisma.order.findMany,
      match.objectContaining({
        where: { customerId: 'cust_1' },
        include: { lines: true },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 10,
      })
    );
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { customerId: 'cust_1' },
    });
  });
});

describe('getOrderByOrderNumber', () => {
  it('loads order with lines by public order number', async () => {
    prisma.order.findFirst.mockResolvedValue({ id: 'ord_1', lines: [] });

    const order = await getOrderByOrderNumber('ORD-123');

    expect(prisma.order.findFirst).toHaveBeenCalledWith({
      where: { orderNumber: 'ORD-123' },
      include: { lines: true },
    });
    expect(order.id).toBe('ord_1');
  });

  it('returns null for blank order number', async () => {
    expect(await getOrderByOrderNumber('')).toBeNull();
    expect(prisma.order.findFirst).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// updateOrderStatus
// ---------------------------------------------------------------------------

describe('updateOrderStatus', () => {
  it('throws INVALID_ORDER_STATUS for unknown status values', async () => {
    await expect(updateOrderStatus('order_1', 'shipped')).rejects.toThrow(
      'INVALID_ORDER_STATUS'
    );
    await expect(updateOrderStatus('order_1', 'unknown')).rejects.toThrow(
      'INVALID_ORDER_STATUS'
    );
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  it('updates order status for valid values', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'pending' }));
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'confirmed' }));

    await updateOrderStatus('order_1', 'confirmed');

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'confirmed' },
    });
  });

  it('emits order.updated when the status changes', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'pending' }));
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'confirmed' }));
    queueEmit.mockResolvedValue(undefined);

    await updateOrderStatus('order_1', 'confirmed');

    expect(queueEmit).toHaveBeenCalledWith('order.updated', {
      orderId: 'order_1',
      previousStatus: 'pending',
      status: 'confirmed',
    });
  });

  it('does not emit order.updated when the status is unchanged', async () => {
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({ status: 'confirmed' })
    );
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'confirmed' }));
    queueEmit.mockResolvedValue(undefined);

    await updateOrderStatus('order_1', 'confirmed');

    expectNotCalledWith(queueEmit, 'order.updated', match.anything());
  });

  for (const status of ['pending', 'confirmed', 'cancelled', 'refunded']) {
    it(`accepts valid status: ${status}`, async () => {
      prisma.order.update.mockResolvedValue(makeOrder({ status }));
      await updateOrderStatus('order_1', status);
    });
  }
});

describe('transitionOrderStatus', () => {
  it('rejects disallowed transitions', async () => {
    prisma.order.findUnique.mockResolvedValue(makeOrder({ status: 'pending' }));

    await expect(transitionOrderStatus('order_1', 'fulfilled')).rejects.toThrow(
      'Invalid status transition.'
    );
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  it('applies allowed admin transitions via updateOrderStatus', async () => {
    prisma.order.findUnique
      .mockResolvedValueOnce(makeOrder({ status: 'pending' }))
      .mockResolvedValueOnce(makeOrder({ status: 'pending' }));
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'paid' }));

    await transitionOrderStatus('order_1', 'paid');

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'paid' },
    });
  });
});

describe('updateOrderNotes', () => {
  it('persists notes on the order', async () => {
    prisma.order.update.mockResolvedValue(makeOrder({ notes: 'Rush' }));

    await updateOrderNotes('order_1', 'Rush');

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { notes: 'Rush' },
    });
  });
});

// ---------------------------------------------------------------------------
// addShipment
// ---------------------------------------------------------------------------

describe('addShipment', () => {
  beforeEach(() => {
    emitBefore.mockResolvedValue(undefined);
  });

  it('calls emitBefore before creating the shipment', async () => {
    const order = {
      id: 'order_1',
      lines: [{ id: 'line_1', quantity: 1, fulfilledQuantity: 0 }],
    };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    prisma.shipment.create.mockResolvedValue({
      id: 'ship_1',
      orderId: 'order_1',
    });
    prisma.shipment.findUnique.mockResolvedValue({
      id: 'ship_1',
      orderId: 'order_1',
      lines: [],
    });
    queueEmit.mockResolvedValue(undefined);

    const data = { carrier: 'USPS', trackingNumber: 'TRK123' };
    await addShipment('order_1', data);

    expect(emitBefore).toHaveBeenCalledWith('shipment.create', {
      orderId: 'order_1',
      order,
      data,
    });
    expect(emitBefore.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.$transaction.mock.invocationCallOrder[0]
    );
  });

  it('emits shipment.created after creating the shipment', async () => {
    const shipment = { id: 'ship_1', orderId: 'order_1', status: 'pending' };
    prisma.order.findUnique.mockResolvedValue({
      id: 'order_1',
      lines: [{ id: 'line_1', quantity: 1, fulfilledQuantity: 0 }],
    });
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    prisma.shipment.create.mockResolvedValue(shipment);
    prisma.shipment.findUnique.mockResolvedValue({
      ...shipment,
      lines: [],
    });
    queueEmit.mockResolvedValue(undefined);

    await addShipment('order_1', { carrier: 'USPS', trackingNumber: 'TRK123' });

    expectCalledWith(prisma.shipment.create, {
      data: match.objectContaining({
        orderId: 'order_1',
        carrier: 'USPS',
        trackingNumber: 'TRK123',
      }),
    });
    expect(queueEmit).toHaveBeenCalledWith('shipment.created', {
      shipmentId: 'ship_1',
      orderId: 'order_1',
    });
  });

  it('does not write shipment rows when a before-hook vetoes', async () => {
    const { HookAbortError } = await import('#/core/events/index.server.js');
    prisma.order.findUnique.mockResolvedValue({
      id: 'order_1',
      lines: [{ id: 'line_1', quantity: 1, fulfilledQuantity: 0 }],
    });
    emitBefore.mockRejectedValue(
      new HookAbortError('Blocked', { code: 'FRAUD_HOLD' })
    );

    await expect(
      addShipment('order_1', { carrier: 'USPS' })
    ).rejects.toBeInstanceOf(HookAbortError);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.shipment.create).not.toHaveBeenCalled();
    expect(queueEmit).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// markShipped
// ---------------------------------------------------------------------------

describe('markShipped', () => {
  beforeEach(() => {
    emitBefore.mockResolvedValue(undefined);
  });

  it('sets status to shipped and emits shipment.shipped', async () => {
    const shipment = {
      id: 'ship_1',
      orderId: 'order_1',
      status: 'shipped',
      shippedAt: new Date(),
      lines: [],
      order: {
        id: 'order_1',
        lines: [{ id: 'line_1', quantity: 1, fulfilledQuantity: 0 }],
      },
    };
    prisma.shipment.findUnique.mockResolvedValue(shipment);
    prisma.$transaction.mockImplementation(async (fn) => fn(prisma));
    prisma.shipment.update.mockResolvedValue({
      ...shipment,
      carrier: 'FedEx',
      trackingNumber: 'TRK456',
    });
    queueEmit.mockResolvedValue(undefined);

    await markShipped('ship_1', { carrier: 'FedEx', trackingNumber: 'TRK456' });

    expectCalledWith(
      prisma.shipment.update,
      match.objectContaining({
        where: { id: 'ship_1' },
        data: match.objectContaining({
          status: 'shipped',
          shippedAt: match.any(Date),
        }),
      })
    );
    expectCalledWith(
      queueEmit,
      'shipment.shipped',
      match.objectContaining({
        shipmentId: 'ship_1',
      })
    );
  });

  it('does not update shipment rows when a before-hook vetoes', async () => {
    const { HookAbortError } = await import('#/core/events/index.server.js');
    prisma.shipment.findUnique.mockResolvedValue({
      id: 'ship_1',
      orderId: 'order_1',
      lines: [],
      order: {
        id: 'order_1',
        lines: [{ id: 'line_1', quantity: 1, fulfilledQuantity: 0 }],
      },
    });
    emitBefore.mockRejectedValue(
      new HookAbortError('Blocked', { code: 'FRAUD_HOLD' })
    );

    await expect(
      markShipped('ship_1', { carrier: 'FedEx' })
    ).rejects.toBeInstanceOf(HookAbortError);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.shipment.update).not.toHaveBeenCalled();
    expect(queueEmit).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// markDelivered
// ---------------------------------------------------------------------------

describe('markDelivered', () => {
  beforeEach(() => {
    emitBefore.mockResolvedValue(undefined);
  });

  it('sets status to delivered and emits shipment.delivered', async () => {
    const shipment = {
      id: 'ship_1',
      orderId: 'order_1',
      status: 'delivered',
      deliveredAt: new Date(),
    };
    prisma.shipment.findUnique.mockResolvedValue({
      id: 'ship_1',
      orderId: 'order_1',
      status: 'shipped',
    });
    prisma.shipment.update.mockResolvedValue(shipment);
    queueEmit.mockResolvedValue(undefined);

    await markDelivered('ship_1');

    expectCalledWith(prisma.shipment.update, {
      where: { id: 'ship_1' },
      data: match.objectContaining({
        status: 'delivered',
        deliveredAt: match.any(Date),
      }),
    });
    expectCalledWith(
      queueEmit,
      'shipment.delivered',
      match.objectContaining({
        shipmentId: 'ship_1',
      })
    );
  });
});

// ---------------------------------------------------------------------------
// createRefund
// ---------------------------------------------------------------------------

describe('createRefund', () => {
  beforeEach(() => {
    emitBefore.mockResolvedValue(undefined);
    getProvider.mockReset();
  });

  it('emits payment.refunded after creating the refund', async () => {
    const refund = {
      id: 'ref_1',
      orderId: 'order_1',
      amountCents: 500,
      status: 'pending',
    };
    prisma.order.findUnique.mockResolvedValue({
      id: 'order_1',
      lines: [],
    });
    prisma.refund.create.mockResolvedValue(refund);
    queueEmit.mockResolvedValue(undefined);

    await createRefund('order_1', {
      amountCents: 500,
      reason: 'Customer request',
    });

    expectCalledWith(prisma.refund.create, {
      data: match.objectContaining({
        orderId: 'order_1',
        amountCents: 500,
        reason: 'Customer request',
      }),
    });
    expect(queueEmit).toHaveBeenCalledWith('payment.refunded', {
      refundId: 'ref_1',
      orderId: 'order_1',
      amountCents: 500,
    });
  });

  it('calls the payment provider when paymentIntentId is present', async () => {
    const refund = {
      id: 'ref_1',
      orderId: 'order_1',
      amountCents: 500,
      status: 'pending',
    };
    const createRefundFn = fn().mockResolvedValue({
      refundId: 're_psp_1',
      status: 'succeeded',
    });

    prisma.order.findUnique.mockResolvedValue({
      id: 'order_1',
      paymentProvider: 'stripe',
      paymentIntentId: 'pi_123',
      currency: 'USD',
      lines: [],
    });
    getProvider.mockReturnValue({ createRefund: createRefundFn });
    prisma.refund.create.mockResolvedValue(refund);
    queueEmit.mockResolvedValue(undefined);

    await createRefund('order_1', { amountCents: 500, reason: 'Return' });

    expect(createRefundFn).toHaveBeenCalledWith({
      paymentIntentId: 'pi_123',
      amountCents: 500,
      reason: 'Return',
      currency: 'USD',
    });
    expectCalledWith(prisma.refund.create, {
      data: match.objectContaining({
        providerRefundId: 're_psp_1',
      }),
    });
  });
});

// ---------------------------------------------------------------------------
// placeOrder — W0-2: tax is computed from shipping address, not hardcoded to 0
// ---------------------------------------------------------------------------

describe('placeOrder — tax computation (W0-2)', () => {
  it('uses totals from computeTotals including taxCents', async () => {
    const session = makeCheckoutSession({
      shippingAddressJson: '{"country":"AU"}',
      shippingOptionJson: '{"id":"flat","priceCents":500}',
    });
    const order = makeOrder({
      subtotalCents: 2000,
      shippingCents: 500,
      taxCents: 200,
      totalCents: 2700,
    });
    const capturedTx = {};

    setupTransaction(capturedTx);
    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);
    computeTotals.mockResolvedValue(
      defaultTotals({ taxCents: 200, totalCents: 2700 })
    );

    await placeOrder('sess_1', {});

    expectCalledWith(
      computeTotals,
      match.objectContaining({
        shippingAddress: { country: 'AU' },
        customerId: 'cust_1',
      })
    );

    expectCalledWith(
      prisma.order.create,
      match.objectContaining({
        data: match.objectContaining({ taxCents: 200 }),
      })
    );
  });

  it('uses taxCents=0 when shippingAddress is absent', async () => {
    const session = makeCheckoutSession({
      shippingAddressJson: null,
      shippingOptionJson: null,
    });
    const order = makeOrder({ taxCents: 0 });
    setupTransaction();
    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.order.create.mockResolvedValue(order);
    prisma.orderLine.create.mockResolvedValue({});
    prisma.cartLine.deleteMany.mockResolvedValue({});
    prisma.cart.update.mockResolvedValue({});
    prisma.checkoutSession.update.mockResolvedValue({});
    decrementInventory.mockResolvedValue(undefined);
    queueEmit.mockResolvedValue(undefined);
    computeTotals.mockResolvedValue(
      defaultTotals({ shippingCents: 0, taxCents: 0 })
    );

    await placeOrder('sess_1', {});

    expectCalledWith(
      prisma.order.create,
      match.objectContaining({
        data: match.objectContaining({ taxCents: 0 }),
      })
    );
  });
});

// ---------------------------------------------------------------------------
// updateOrderStatus — W0-4: paid and fulfilled are now valid
// ---------------------------------------------------------------------------

describe('updateOrderStatus — extended valid statuses (W0-4)', () => {
  for (const status of [
    'pending',
    'confirmed',
    'paid',
    'fulfilled',
    'cancelled',
    'refunded',
  ]) {
    it(`accepts valid status: ${status}`, async () => {
      prisma.order.update.mockResolvedValue(makeOrder({ status }));
      await updateOrderStatus('order_1', status);
    });
  }
});

// ---------------------------------------------------------------------------
// createRefund — W0-5: restores inventory after refund
// ---------------------------------------------------------------------------

describe('createRefund — inventory restore (W0-5)', () => {
  it('calls incrementInventory with order lines after creating refund', async () => {
    const refund = {
      id: 'ref_1',
      orderId: 'order_1',
      amountCents: 500,
      status: 'pending',
    };
    const order = {
      id: 'order_1',
      lines: [
        { id: 'line_1', variantId: 'var_1', quantity: 2 },
        { id: 'line_2', variantId: 'var_2', quantity: 1 },
      ],
    };

    prisma.refund.create.mockResolvedValue(refund);
    prisma.order.findUnique.mockResolvedValue(order);
    queueEmit.mockResolvedValue(undefined);

    await createRefund('order_1', { amountCents: 500 });

    expect(incrementInventory).toHaveBeenCalledWith([
      { variantId: 'var_1', quantity: 2 },
      { variantId: 'var_2', quantity: 1 },
    ]);
  });

  it('skips incrementInventory when order has no lines with variantId', async () => {
    const refund = {
      id: 'ref_1',
      orderId: 'order_1',
      amountCents: 500,
      status: 'pending',
    };
    const order = {
      id: 'order_1',
      lines: [{ id: 'line_1', variantId: null, quantity: 1 }],
    };

    prisma.refund.create.mockResolvedValue(refund);
    prisma.order.findUnique.mockResolvedValue(order);
    queueEmit.mockResolvedValue(undefined);

    await createRefund('order_1', { amountCents: 500 });

    expect(incrementInventory).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// cancelOrder — W0-5: restores inventory + sets status to cancelled
// ---------------------------------------------------------------------------

describe('cancelOrder (W0-5)', () => {
  it('restores inventory and marks order cancelled', async () => {
    const order = {
      id: 'order_1',
      orderNumber: 'ORD-123',
      status: 'pending',
      lines: [{ id: 'line_1', variantId: 'var_1', quantity: 3 }],
      shipments: [],
      refunds: [],
    };

    prisma.order.findUnique.mockResolvedValue(order);
    prisma.order.update.mockResolvedValue({ ...order, status: 'cancelled' });
    queueEmit.mockResolvedValue(undefined);

    await cancelOrder('order_1');

    expect(incrementInventory).toHaveBeenCalledWith([
      { variantId: 'var_1', quantity: 3 },
    ]);
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'cancelled' },
    });
    expectCalledWith(
      queueEmit,
      'order.cancelled',
      match.objectContaining({
        orderId: 'order_1',
      })
    );
  });

  it('throws ORDER_NOT_FOUND when order does not exist', async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(cancelOrder('nonexistent')).rejects.toThrow('ORDER_NOT_FOUND');
    expect(incrementInventory).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// registerPaymentEventHandlers — W0-4: event subscribers
// ---------------------------------------------------------------------------

describe('registerPaymentEventHandlers (W0-4)', () => {
  it('registers a payment.succeeded handler that confirms the order', async () => {
    const handlers = {};
    const on = fn((event, handler) => {
      handlers[event] = handler;
    });

    registerPaymentEventHandlers({ on });

    expectCalledWith(on, 'payment.succeeded', match.any(Function));
    expectCalledWith(on, 'payment.failed', match.any(Function));

    // Simulate payment.succeeded event
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'confirmed' }));
    queueEmit.mockResolvedValue(undefined);

    await handlers['payment.succeeded']({ orderId: 'order_1' });

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'confirmed' },
    });
    expectCalledWith(
      queueEmit,
      'order.confirmed',
      match.objectContaining({ orderId: 'order_1' })
    );
  });

  it('payment.succeeded handler is a no-op when orderId is missing', async () => {
    const handlers = {};
    const on = fn((event, handler) => {
      handlers[event] = handler;
    });

    registerPaymentEventHandlers({ on });

    await handlers['payment.succeeded']({});

    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  it('payment.failed handler cancels the order (restores inventory)', async () => {
    const order = {
      id: 'order_1',
      orderNumber: 'ORD-123',
      status: 'pending',
      lines: [{ id: 'line_1', variantId: 'var_1', quantity: 1 }],
      shipments: [],
      refunds: [],
    };

    const handlers = {};
    const on = fn((event, handler) => {
      handlers[event] = handler;
    });
    registerPaymentEventHandlers({ on });

    prisma.order.findUnique.mockResolvedValue(order);
    prisma.order.update.mockResolvedValue({ ...order, status: 'cancelled' });
    queueEmit.mockResolvedValue(undefined);

    await handlers['payment.failed']({ orderId: 'order_1' });

    expect(incrementInventory).toHaveBeenCalled();
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'cancelled' },
    });
  });
});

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
  it('emits order.fulfilled when the order transitions to fulfilled', async () => {
    prisma.order.findUnique.mockResolvedValue(
      makeOrder({
        status: 'confirmed',
        lines: [{ quantity: 2, fulfilledQuantity: 2 }],
      })
    );
    prisma.order.update.mockResolvedValue(makeOrder({ status: 'fulfilled' }));
    queueEmit.mockResolvedValue(undefined);

    await syncOrderFulfillmentStatus('order_1');

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'fulfilled' },
    });
    expect(queueEmit).toHaveBeenCalledWith('order.fulfilled', {
      orderId: 'order_1',
      status: 'fulfilled',
    });
  });
});
