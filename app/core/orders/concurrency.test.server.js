// app/core/orders/concurrency.test.server.js
// Orders and balance changes that run at the same time, against the real
// database. On Postgres they interleave; SQLite runs write transactions one
// after the other, and must end in the same state.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Cart,
  CartLine,
  CheckoutSession,
  Discount,
  GiftCard,
  InventoryLevel,
  OrderLine,
  Referral,
  ReferralCode,
  Return,
  ReturnLine,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertLocation,
  insertOrder,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

// Events go to a queue of their own; what this file checks is the database.
const queueEmit = fn();
await mockModule('#/core/events/job.server.js', { queueEmit });

const { CHECKOUT_STEP } = await import('#/core/checkout/session.js');
const { redeemGiftCard } = await import('#/core/gift-cards/index.server.js');
const { decrementInventory, setInventoryLevelQuantity } =
  await import('#/core/inventory/index.server.js');
const {
  earnLoyaltyPoints,
  getLoyaltyBalance,
  redeemLoyaltyPoints,
  registerLoyaltySubscribers,
} = await import('#/core/loyalty/index.server.js');
const { placeOrder } = await import('#/core/orders/place.server.js');
const { completeReturn, receiveReturn } =
  await import('#/core/returns/index.server.js');
const { getStoreCreditBalance, issueStoreCredit, redeemStoreCredit } =
  await import('#/core/store-credit/index.server.js');

// More than the 10 connections of a Postgres pool.
const PARALLEL = 12;

/**
 * Run `task` `count` times at once.
 *
 * @template T
 * @param {number} count
 * @param {(index: number) => Promise<T>} task
 * @returns {Promise<{ values: T[], errors: string[] }>}
 */
async function inParallel(count, task) {
  const results = await Promise.allSettled(
    Array.from({ length: count }, (_, index) => task(index))
  );
  return {
    values: results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
    errors: results.flatMap((r) =>
      r.status === 'rejected' ? [r.reason.message] : []
    ),
  };
}

/** @param {number} quantity */
async function insertStockedVariant(quantity) {
  const variant = await insertVariant({
    inventoryTracked: true,
    inventoryCount: quantity,
  });
  const location =
    (await db.query.location.findFirst({ where: { isDefault: true } })) ??
    (await insertLocation({ code: 'default', isDefault: true }));
  await insertRow(InventoryLevel, {
    variantId: variant.id,
    locationId: location.id,
    quantity,
  });
  return { variant, location };
}

/** @param {string} variantId */
async function stockOf(variantId) {
  const [variant, levels] = await Promise.all([
    db.query.productVariant.findFirst({ where: { id: variantId } }),
    db.query.inventoryLevel.findMany({ where: { variantId } }),
  ]);
  return {
    count: variant?.inventoryCount,
    levels: levels.reduce((sum, level) => sum + level.quantity, 0),
  };
}

/**
 * A saved checkout for one unit of each variant at 1000.
 *
 * @param {string[]} variantIds
 * @param {Partial<typeof CheckoutSession.$inferInsert>} [values]
 */
async function insertCheckout(variantIds, values = {}) {
  const cart = await insertRow(Cart, {
    token: crypto.randomUUID(),
    currency: 'USD',
  });
  for (const variantId of variantIds) {
    await insertRow(CartLine, {
      cartId: cart.id,
      variantId,
      quantity: 1,
      priceCentsSnapshot: 1000,
      titleSnapshot: 'Hat',
    });
  }
  return insertRow(CheckoutSession, {
    cartId: cart.id,
    email: 'buyer@example.com',
    step: CHECKOUT_STEP,
    paymentProvider: 'manual',
    ...values,
  });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

describe('orders placed at the same time', () => {
  it('places one order when a checkout is submitted several times', async () => {
    const { variant } = await insertStockedVariant(100);
    const session = await insertCheckout([variant.id]);

    const { values, errors } = await inParallel(5, () =>
      placeOrder(session.id)
    );

    expect(errors).toEqual([]);
    expect(new Set(values.map((order) => order.id)).size).toBe(1);
    expect(await db.query.order.findMany()).toHaveLength(1);
    // The order's events are queued once, by the request that placed it.
    expect(
      queueEmit.mock.calls.filter(
        (call) => call.arguments[0] === 'order.created'
      )
    ).toHaveLength(1);
    expect(await stockOf(variant.id)).toEqual({ count: 99, levels: 99 });
  });

  it('places one order when two checkouts share a cart', async () => {
    const { variant } = await insertStockedVariant(100);
    const first = await insertCheckout([variant.id]);
    const second = await insertRow(CheckoutSession, {
      cartId: first.cartId,
      email: 'buyer@example.com',
      step: CHECKOUT_STEP,
      paymentProvider: 'manual',
    });
    const sessions = [first, second];

    const { values, errors } = await inParallel(2, (index) =>
      placeOrder(sessions[index].id)
    );

    expect(values).toHaveLength(1);
    expect(errors).toEqual(['CART_EMPTY']);
    expect(await db.query.orderLine.findMany()).toHaveLength(1);
  });

  it('sells no more than the stock, and gives each order its own number', async () => {
    const { variant } = await insertStockedVariant(PARALLEL - 2);
    const sessions = [];
    for (let i = 0; i < PARALLEL; i++) {
      sessions.push(await insertCheckout([variant.id]));
    }

    const { values, errors } = await inParallel(PARALLEL, (index) =>
      placeOrder(sessions[index].id)
    );

    expect(errors).toEqual([
      'INSUFFICIENT_INVENTORY',
      'INSUFFICIENT_INVENTORY',
    ]);
    expect(new Set(values.map((order) => order.orderNumber)).size).toBe(
      PARALLEL - 2
    );
    expect(await stockOf(variant.id)).toEqual({ count: 0, levels: 0 });
  });

  it('does not deadlock when carts list the same variants in another order', async () => {
    const { variant: a } = await insertStockedVariant(100);
    const { variant: b } = await insertStockedVariant(100);
    const sessions = [];
    for (let i = 0; i < PARALLEL; i++) {
      sessions.push(await insertCheckout(i % 2 ? [a.id, b.id] : [b.id, a.id]));
    }

    const { errors } = await inParallel(PARALLEL, (index) =>
      placeOrder(sessions[index].id)
    );

    expect(errors).toEqual([]);
    expect(await stockOf(a.id)).toEqual({ count: 88, levels: 88 });
    expect(await stockOf(b.id)).toEqual({ count: 88, levels: 88 });
  });

  it('uses a discount no more often than it allows', async () => {
    const { variant } = await insertStockedVariant(100);
    const discount = await insertRow(Discount, {
      code: 'ONCE',
      type: 'percent',
      value: 10,
      maxUsesCount: 1,
    });
    const sessions = [];
    for (let i = 0; i < 4; i++) {
      sessions.push(await insertCheckout([variant.id], { couponCode: 'ONCE' }));
    }

    await inParallel(4, (index) => placeOrder(sessions[index].id));

    const used = await db.query.discount.findFirst({
      where: { id: discount.id },
    });
    expect(used?.usedCount).toBe(1);
    expect(await db.query.orderDiscount.findMany()).toHaveLength(1);
  });

  it('spends store credit once across the checkouts of a customer', async () => {
    const customer = await insertCustomer();
    await issueStoreCredit(customer.id, { amountCents: 1000 });
    const sessions = [];
    for (let i = 0; i < 8; i++) {
      // Its own variant: a shared one would already make the orders wait.
      const { variant } = await insertStockedVariant(100);
      sessions.push(
        await insertCheckout([variant.id], {
          customerId: customer.id,
          storeCreditCents: 1000,
        })
      );
    }

    await inParallel(8, (index) => placeOrder(sessions[index].id));

    const orders = await db.query.order.findMany();
    expect(orders.reduce((sum, order) => sum + order.storeCreditCents, 0)).toBe(
      1000
    );
    expect(await getStoreCreditBalance(customer.id)).toBe(0);
  });
});

describe('balances changed at the same time', () => {
  it('redeems a gift card up to its balance', async () => {
    const card = await insertRow(GiftCard, {
      code: 'GIFT',
      initialBalanceCents: 1000,
      balanceCents: 1000,
      currency: 'USD',
    });

    const { values } = await inParallel(PARALLEL, () =>
      redeemGiftCard(card.id, { amountCents: 400 })
    );

    expect(values).toHaveLength(2);
    const after = await db.query.giftCard.findFirst({ where: { id: card.id } });
    expect(after?.balanceCents).toBe(200);
    expect(await db.query.giftCardRedemption.findMany()).toHaveLength(2);
  });

  it('redeems store credit up to the balance, and loses no credit', async () => {
    const customer = await insertCustomer();
    await inParallel(PARALLEL, () =>
      issueStoreCredit(customer.id, { amountCents: 100 })
    );
    expect(await getStoreCreditBalance(customer.id)).toBe(PARALLEL * 100);

    const { values, errors } = await inParallel(PARALLEL, () =>
      redeemStoreCredit(customer.id, { amountCents: 500 })
    );

    expect(values).toHaveLength(2);
    expect(new Set(errors)).toEqual(new Set(['INSUFFICIENT_STORE_CREDIT']));
    expect(await getStoreCreditBalance(customer.id)).toBe(200);
  });

  it('redeems loyalty points up to the balance, and loses no points', async () => {
    const customer = await insertCustomer();
    await inParallel(PARALLEL, () =>
      earnLoyaltyPoints(customer.id, { points: 100 })
    );
    expect(await getLoyaltyBalance(customer.id)).toBe(PARALLEL * 100);

    const { values, errors } = await inParallel(PARALLEL, () =>
      redeemLoyaltyPoints(customer.id, { points: 500 })
    );

    expect(values).toHaveLength(2);
    expect(new Set(errors)).toEqual(new Set(['INSUFFICIENT_LOYALTY_POINTS']));
    expect(await getLoyaltyBalance(customer.id)).toBe(200);
  });

  it('grants a referral bonus once', async () => {
    const [referrer, referred] = [
      await insertCustomer(),
      await insertCustomer(),
    ];
    const code = await insertRow(ReferralCode, {
      customerId: referrer.id,
      code: 'FRIEND',
    });
    await insertRow(Referral, {
      referralCodeId: code.id,
      referredCustomerId: referred.id,
    });
    const orders = [];
    for (let i = 0; i < 4; i++) {
      orders.push(await insertOrder({ customerId: referred.id }));
    }
    /** @type {Record<string, Function>} */
    const handlers = {};
    registerLoyaltySubscribers({
      on: (/** @type {string} */ name, /** @type {Function} */ handler) => {
        handlers[name] = handler;
      },
    });

    await inParallel(4, (index) =>
      handlers['order.confirmed']({ orderId: orders[index].id })
    );

    expect(await getLoyaltyBalance(referrer.id)).toBe(500);
  });
});

describe('stock changed at the same time', () => {
  it('takes no more units than there are', async () => {
    const { variant } = await insertStockedVariant(3);

    const { values, errors } = await inParallel(8, () =>
      decrementInventory([{ variantId: variant.id, quantity: 1 }])
    );

    expect(values).toHaveLength(3);
    expect(new Set(errors)).toEqual(new Set(['INSUFFICIENT_INVENTORY']));
    expect(await stockOf(variant.id)).toEqual({ count: 0, levels: 0 });
  });

  it('keeps the variant count equal to its location levels', async () => {
    const { variant } = await insertStockedVariant(50);
    const locations = [];
    for (let i = 0; i < 8; i++) locations.push(await insertLocation());

    const { errors } = await inParallel(8, (index) =>
      setInventoryLevelQuantity(variant.id, locations[index].id, 10)
    );

    expect(errors).toEqual([]);
    expect(await stockOf(variant.id)).toEqual({ count: 130, levels: 130 });
  });

  it('creates one level for a variant that has none yet', async () => {
    const variant = await insertVariant({
      inventoryTracked: true,
      inventoryCount: PARALLEL,
    });

    const { errors } = await inParallel(PARALLEL, () =>
      decrementInventory([{ variantId: variant.id, quantity: 1 }])
    );

    expect(errors).toEqual([]);
    expect(await stockOf(variant.id)).toEqual({ count: 0, levels: 0 });
  });

  it('restocks and credits a return once', async () => {
    const { variant } = await insertStockedVariant(10);
    const customer = await insertCustomer();
    const order = await insertOrder({ customerId: customer.id });
    const line = await insertRow(OrderLine, {
      orderId: order.id,
      variantId: variant.id,
      title: 'Hat',
      quantity: 1,
      priceCents: 1000,
      totalCents: 1000,
    });
    const record = await insertRow(Return, {
      orderId: order.id,
      customerId: customer.id,
      status: 'approved',
      resolution: 'store_credit',
    });
    await insertRow(ReturnLine, {
      returnId: record.id,
      orderLineId: line.id,
      quantity: 1,
    });

    const received = await inParallel(3, () => receiveReturn(record.id));
    expect(received.values).toHaveLength(1);
    expect(await stockOf(variant.id)).toEqual({ count: 11, levels: 11 });

    const completed = await inParallel(3, () => completeReturn(record.id));
    expect(completed.values).toHaveLength(1);
    expect(await getStoreCreditBalance(customer.id)).toBe(1000);
  });
});
