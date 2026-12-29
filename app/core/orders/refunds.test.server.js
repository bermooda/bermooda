// app/core/orders/refunds.test.server.js
// Refunds, cancellation and the returns they share stock and money with,
// against the real database: only events and the payment provider are stubs.

import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';
import {
  BundleItem,
  GiftCard,
  InventoryLevel,
  OrderLine,
  Refund,
  Return,
  ReturnLine,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  expectCalledWith,
  expectNotCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertLocation,
  insertOrder,
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

const queueEmit = fn();
const sendErrorAlert = fn();
await mockModule('#/core/events/job.server.js', { queueEmit });
await mockModule(
  '#/libs/alerting/index.server.js',
  { sendErrorAlert },
  { actual: true }
);

const { deny, off, on } = await import('#/core/events/index.server.js');
const { getGiftCardByCode, redeemGiftCard } =
  await import('#/core/gift-cards/index.server.js');
const { earnLoyaltyPoints, getLoyaltyBalance, redeemLoyaltyPoints } =
  await import('#/core/loyalty/index.server.js');
const {
  addShipment,
  cancelOrder,
  createRefund,
  loadOrderAdminDetailData,
  markShipped,
  transitionOrderStatus,
  updateOrderStatus,
} = await import('#/core/orders/index.server.js');
const { registerProvider, unregisterProvider } =
  await import('#/core/payments/index.server.js');
const { completeReturn, receiveReturn, requestReturn } =
  await import('#/core/returns/index.server.js');
const { getStoreCreditBalance, issueStoreCredit, redeemStoreCredit } =
  await import('#/core/store-credit/index.server.js');

const provider = { name: 'Test Pay', createRefund: fn() };
const PAID = {
  status: 'paid',
  totalCents: 1000,
  paymentProvider: 'testpay',
  paymentIntentId: 'pi_1',
};

/**
 * Run `task` `count` times at once, or one after the other on SQLite, where
 * transactions of one process can't overlap. Failures are left out.
 *
 * @template T
 * @param {number} count
 * @param {(index: number) => Promise<T>} task
 */
async function inParallel(count, task) {
  const indexes = Array.from({ length: count }, (_, index) => index);
  if (getDatabaseProvider() === 'sqlite') {
    const values = [];
    for (const index of indexes) {
      await task(index).then(
        (value) => values.push(value),
        () => {}
      );
    }
    return values;
  }
  const results = await Promise.allSettled(indexes.map(task));
  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}

/** @param {number} quantity */
async function insertStock(quantity) {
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
  return variant;
}

/** @param {string} variantId */
async function stockOf(variantId) {
  const variant = await db.query.productVariant.findFirst({
    where: { id: variantId },
  });
  return variant?.inventoryCount;
}

/**
 * An order of `quantity` × a variant with nothing left in stock.
 *
 * @param {Parameters<typeof insertOrder>[0]} [values]
 * @param {Partial<typeof OrderLine.$inferInsert>} [lineValues]
 */
async function insertStockedOrder(values = {}, lineValues = {}) {
  const variant = await insertStock(0);
  const order = await insertOrder({ ...PAID, ...values });
  const line = await insertRow(OrderLine, {
    orderId: order.id,
    variantId: variant.id,
    title: 'Hat',
    quantity: 2,
    priceCents: 500,
    totalCents: 1000,
    ...lineValues,
  });
  return { order, line, variant };
}

/** @param {string} id */
async function statusOf(id) {
  return (await db.query.order.findFirst({ where: { id } }))?.status;
}

/** @param {string} orderId */
function refundsOf(orderId) {
  return db.query.refund.findMany({
    where: { orderId },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * @param {string} orderId
 * @param {string} orderLineId
 * @param {string} status
 */
async function insertReturn(orderId, orderLineId, status, quantity = 1) {
  const record = await insertRow(Return, { orderId, status });
  await insertRow(ReturnLine, { returnId: record.id, orderLineId, quantity });
  return record;
}

/** An error the way a provider reports a refused request. */
function refusal(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  queueEmit.mockReset();
  provider.createRefund.mockReset();
  provider.createRefund.mockResolvedValue({
    refundId: 're_1',
    status: 'succeeded',
  });
  unregisterProvider('testpay');
  registerProvider('testpay', provider);
});

describe('the amount of a refund', () => {
  it('must be a positive whole number of cents', async () => {
    const order = await insertOrder(PAID);
    for (const amountCents of [0, -100, 10.5, NaN, Infinity, '100', null]) {
      await expect(
        createRefund(order.id, { amountCents })
      ).rejects.toMatchObject({ code: 'INVALID_REFUND_AMOUNT', status: 400 });
    }
    expect(await refundsOf(order.id)).toEqual([]);
    expect(provider.createRefund).toHaveBeenCalledTimes(0);
  });

  it('must be payable in the currency', async () => {
    const order = await insertOrder({ ...PAID, currency: 'JPY' });
    await expect(
      createRefund(order.id, { amountCents: 150 })
    ).rejects.toMatchObject({ code: 'INVALID_REFUND_AMOUNT' });
    await createRefund(order.id, { amountCents: 200 });
  });

  it('is limited to what was charged, less earlier refunds', async () => {
    const order = await insertOrder(PAID);
    await createRefund(order.id, { amountCents: 700 });

    await expect(
      createRefund(order.id, { amountCents: 301 })
    ).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_REMAINING' });
    await createRefund(order.id, { amountCents: 300 });
    await expect(
      createRefund(order.id, { amountCents: 1 })
    ).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_REMAINING' });

    expect(provider.createRefund).toHaveBeenCalledTimes(2);
  });

  it('is limited for refunds that run at the same time', async () => {
    const order = await insertOrder(PAID);

    const refunds = await inParallel(8, (index) =>
      createRefund(order.id, { amountCents: 400, reason: `Refund ${index}` })
    );

    expect(refunds).toHaveLength(2);
    expect(await refundsOf(order.id)).toHaveLength(2);
    expect(provider.createRefund).toHaveBeenCalledTimes(2);
  });

  it('needs a paid order', async () => {
    for (const status of ['pending', 'pending_payment']) {
      const order = await insertOrder({ ...PAID, status });
      await expect(
        createRefund(order.id, { amountCents: 100 })
      ).rejects.toMatchObject({ code: 'ORDER_NOT_PAID' });
    }
    expect(provider.createRefund).toHaveBeenCalledTimes(0);
  });

  it('that is left is part of the order detail', async () => {
    const order = await insertOrder(PAID);
    await createRefund(order.id, { amountCents: 300 });
    await insertRow(Refund, {
      orderId: order.id,
      amountCents: 500,
      status: 'failed',
    });
    expect((await loadOrderAdminDetailData(order.id)).refundableCents).toBe(
      700
    );

    const unpaid = await insertOrder({ ...PAID, status: 'pending' });
    expect((await loadOrderAdminDetailData(unpaid.id)).refundableCents).toBe(0);
  });
});

describe('asking the provider', () => {
  it('happens after the refund is recorded, with an idempotency key', async () => {
    const order = await insertOrder(PAID);
    let recorded;
    provider.createRefund.mockImplementation(async () => {
      recorded = await refundsOf(order.id);
      return { refundId: 're_9', status: 'succeeded' };
    });

    const refund = await createRefund(order.id, { amountCents: 100 });

    expect(recorded).toMatchObject([
      { id: refund.id, status: 'processing', amountCents: 100 },
    ]);
    expectCalledWith(
      provider.createRefund,
      match.objectContaining({ idempotencyKey: `refund-${refund.id}` })
    );
    expect(refund).toMatchObject({
      status: 'succeeded',
      providerRefundId: 're_9',
    });
  });

  it('keeps a refund that is not settled yet as pending', async () => {
    const order = await insertOrder(PAID);
    provider.createRefund.mockResolvedValue({
      refundId: 're_2',
      status: 'PENDING',
    });
    const refund = await createRefund(order.id, { amountCents: 100 });
    expect(refund.status).toBe('pending');
  });

  it('marks a refused refund as failed and frees its amount', async () => {
    const { order, variant } = await insertStockedOrder();
    provider.createRefund.mockRejectedValueOnce(refusal('Charge disputed'));

    await expect(
      createRefund(order.id, { amountCents: 1000 })
    ).rejects.toMatchObject({
      code: 'REFUND_FAILED',
      message: 'The payment provider refused the refund: Charge disputed',
    });

    expect(await refundsOf(order.id)).toMatchObject([{ status: 'failed' }]);
    expect(await statusOf(order.id)).toBe('paid');
    expect(await stockOf(variant.id)).toBe(0);
    expectNotCalledWith(queueEmit, 'payment.refunded', match.anything());
    expect(sendErrorAlert).toHaveBeenCalledTimes(1);

    await createRefund(order.id, { amountCents: 1000 });
    expect(await statusOf(order.id)).toBe('refunded');
  });

  it('treats a refund the provider reports as failed the same', async () => {
    const order = await insertOrder(PAID);
    provider.createRefund.mockResolvedValue({
      refundId: 're_3',
      status: 'failed',
    });
    await expect(
      createRefund(order.id, { amountCents: 100 })
    ).rejects.toMatchObject({ code: 'REFUND_FAILED' });
    expect(await refundsOf(order.id)).toMatchObject([{ status: 'failed' }]);
  });

  it('continues a refund whose answer was lost, and keeps its amount reserved', async () => {
    const order = await insertOrder(PAID);
    provider.createRefund.mockRejectedValueOnce(new Error('socket hang up'));

    await expect(
      createRefund(order.id, { amountCents: 800, reason: 'Late' })
    ).rejects.toMatchObject({ code: 'REFUND_UNCONFIRMED' });
    expect(await refundsOf(order.id)).toMatchObject([
      { status: 'unconfirmed' },
    ]);
    await expect(
      createRefund(order.id, { amountCents: 500, reason: 'Late' })
    ).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_REMAINING' });

    await createRefund(order.id, { amountCents: 800, reason: 'Late' });

    expect(await refundsOf(order.id)).toMatchObject([
      { status: 'succeeded', providerRefundId: 're_1' },
    ]);
    const keys = provider.createRefund.mock.calls.map(
      (call) => call.arguments[0].idempotencyKey
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('does not repeat a refund that is still being made', async () => {
    const order = await insertOrder(PAID);
    let answer;
    const asked = new Promise((resolve) => {
      provider.createRefund.mockImplementation(() => {
        resolve();
        return new Promise((done) => {
          answer = () => done({ refundId: 're_1', status: 'succeeded' });
        });
      });
    });

    const first = createRefund(order.id, { amountCents: 100 });
    await asked;
    await expect(
      createRefund(order.id, { amountCents: 100 })
    ).rejects.toMatchObject({ code: 'REFUND_IN_PROGRESS', status: 409 });
    answer();

    expect((await first).status).toBe('succeeded');
    expect(provider.createRefund).toHaveBeenCalledTimes(1);
  });

  it('continues a refund that a restart cut off', async () => {
    const order = await insertOrder(PAID);
    const cutOff = await insertRow(Refund, {
      orderId: order.id,
      amountCents: 100,
      status: 'processing',
      updatedAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    const refund = await createRefund(order.id, { amountCents: 100 });
    expect(refund).toMatchObject({ id: cutOff.id, status: 'succeeded' });
  });

  it('is skipped for a refund already made there, recorded once', async () => {
    const order = await insertOrder(PAID);
    const data = { amountCents: 100, providerRefundId: 're_dashboard' };

    const first = await createRefund(order.id, data);
    const second = await createRefund(order.id, data);

    expect(second.id).toBe(first.id);
    expect(first).toMatchObject({
      status: 'succeeded',
      providerRefundId: 're_dashboard',
    });
    expect(provider.createRefund).toHaveBeenCalledTimes(0);
    expect(await refundsOf(order.id)).toHaveLength(1);
  });
});

describe('stock and status after a refund', () => {
  it('stay as they are after a partial refund', async () => {
    const { order, variant } = await insertStockedOrder();
    await createRefund(order.id, { amountCents: 100 });
    await createRefund(order.id, { amountCents: 100 });

    expect(await stockOf(variant.id)).toBe(0);
    expect(await statusOf(order.id)).toBe('paid');
  });

  it('change once when the last of the payment is refunded', async () => {
    const { order, line, variant } = await insertStockedOrder();
    await createRefund(order.id, { amountCents: 400 });
    await createRefund(order.id, { amountCents: 600 });

    expect(await stockOf(variant.id)).toBe(2);
    expect(await statusOf(order.id)).toBe('refunded');
    expect(
      await db.query.orderLine.findFirst({ where: { id: line.id } })
    ).toMatchObject({ returnedQuantity: 2 });
    expect(queueEmit).toHaveBeenCalledWith('order.updated', {
      orderId: order.id,
      previousStatus: 'paid',
      status: 'refunded',
    });
  });

  it('leave shipped and returned items out', async () => {
    const { order, variant } = await insertStockedOrder(
      {},
      { quantity: 5, fulfilledQuantity: 3, returnedQuantity: 1 }
    );
    await createRefund(order.id, { amountCents: 1000 });
    expect(await stockOf(variant.id)).toBe(2);
  });

  it('leave an order paid with balances open, to be cancelled', async () => {
    const { order, variant } = await insertStockedOrder({ giftCardCents: 200 });
    await createRefund(order.id, { amountCents: 1000 });
    expect(await statusOf(order.id)).toBe('paid');
    expect(await stockOf(variant.id)).toBe(0);
  });

  it('do not restock again when the order was cancelled before', async () => {
    const { order, variant } = await insertStockedOrder();
    await cancelOrder(order.id);
    expect(provider.createRefund).toHaveBeenCalledTimes(0);

    await createRefund(order.id, { amountCents: 1000 });

    expect(await stockOf(variant.id)).toBe(2);
    expect(await statusOf(order.id)).toBe('refunded');
    await expect(cancelOrder(order.id)).rejects.toMatchObject({
      code: 'INVALID_ORDER_STATUS_TRANSITION',
    });
    expect(await stockOf(variant.id)).toBe(2);
  });
});

describe('cancelling an order', () => {
  /** An order of 1000 + 200 gift card + 300 store credit + 400 in points. */
  async function insertTenderOrder() {
    const customer = await insertCustomer();
    const card = await insertRow(GiftCard, {
      code: 'CARD',
      initialBalanceCents: 200,
      balanceCents: 200,
    });
    await issueStoreCredit(customer.id, { amountCents: 500 });
    await earnLoyaltyPoints(customer.id, { points: 450 });
    const result = await insertStockedOrder({
      customerId: customer.id,
      giftCardCents: 200,
      storeCreditCents: 300,
      loyaltyPointsCents: 400,
    });
    const reference = {
      referenceType: 'order',
      referenceId: result.order.id,
    };
    await redeemStoreCredit(customer.id, { amountCents: 300, ...reference });
    await redeemLoyaltyPoints(customer.id, { points: 400, ...reference });
    await redeemGiftCard(card.id, {
      amountCents: 200,
      orderId: result.order.id,
    });
    // Points the order earned are not a payment.
    await earnLoyaltyPoints(customer.id, { points: 10, ...reference });

    const balances = async () => ({
      card: (await db.query.giftCard.findFirst())?.balanceCents,
      credit: await getStoreCreditBalance(customer.id),
      points: await getLoyaltyBalance(customer.id),
    });
    return { ...result, customer, balances };
  }

  it('returns its gift card, store credit and points, once', async () => {
    const { order, variant, balances } = await insertTenderOrder();
    expect(await balances()).toEqual({ card: 0, credit: 200, points: 60 });

    await cancelOrder(order.id);
    expect((await cancelOrder(order.id)).status).toBe('cancelled');

    expect(await balances()).toEqual({ card: 200, credit: 500, points: 460 });
    expect(await getGiftCardByCode('CARD', 'USD')).toBeTruthy();
    expect(await stockOf(variant.id)).toBe(2);
    expect(
      queueEmit.mock.calls.filter(
        (call) => call.arguments[0] === 'order.cancelled'
      )
    ).toHaveLength(1);
  });

  it('happens once for requests at the same time', async () => {
    const { order, variant, balances } = await insertTenderOrder();
    const cancelled = await inParallel(6, () => cancelOrder(order.id));

    expect(cancelled).toHaveLength(6);
    expect(await balances()).toEqual({ card: 200, credit: 500, points: 460 });
    expect(await stockOf(variant.id)).toBe(2);
  });

  it('never gives back more than the order was worth', async () => {
    const { order, line, balances } = await insertTenderOrder();
    // Worth 1900: a refund of 1000 and a return credit of 500 leave 400.
    await createRefund(order.id, { amountCents: 1000 });
    const record = await insertReturn(order.id, line.id, 'refunded');
    await db
      .update(Return)
      .set({ storeCreditCents: 500 })
      .where(eq(Return.id, record.id));

    await cancelOrder(order.id);

    // Store credit first, then 100 of the 400 points.
    expect(await balances()).toEqual({ card: 0, credit: 500, points: 160 });
  });

  it('changes nothing when a step fails', async () => {
    const { order, variant, balances } = await insertTenderOrder();
    queueEmit.mockImplementation((event) => {
      if (event === 'inventory.restocked') throw new Error('queue down');
    });

    await expect(cancelOrder(order.id)).rejects.toThrow('queue down');

    expect(await statusOf(order.id)).toBe('paid');
    expect(await stockOf(variant.id)).toBe(0);
    expect(await balances()).toEqual({ card: 0, credit: 200, points: 60 });
  });

  it('restocks the parts of a bundle', async () => {
    const part = await insertStock(0);
    const bundle = await insertProduct({ productType: 'bundle' });
    const variant = await insertVariant({ productId: bundle.id });
    await insertRow(BundleItem, {
      bundleProductId: bundle.id,
      componentVariantId: part.id,
      quantity: 3,
    });
    const { order } = await insertStockedOrder({}, { variantId: variant.id });

    await cancelOrder(order.id);

    expect(await stockOf(part.id)).toBe(6);
  });

  it('leaves the stock of an order that shipped', async () => {
    const { order, variant } = await insertStockedOrder({
      status: 'fulfilled',
    });
    await cancelOrder(order.id);
    expect(await statusOf(order.id)).toBe('cancelled');
    expect(await stockOf(variant.id)).toBe(0);
  });

  it('is what every status change to cancelled does', async () => {
    const byApi = await insertStockedOrder();
    await updateOrderStatus(byApi.order.id, 'cancelled');
    expect(await stockOf(byApi.variant.id)).toBe(2);

    const byPage = await insertStockedOrder({ status: 'confirmed' });
    await transitionOrderStatus(byPage.order.id, 'cancelled');
    expect(await stockOf(byPage.variant.id)).toBe(2);
    expect(queueEmit).toHaveBeenCalledWith('order.cancelled', {
      orderId: byPage.order.id,
      orderNumber: byPage.order.orderNumber,
    });
  });

  it('can be vetoed by a plugin from every caller', async () => {
    const { order } = await insertStockedOrder();
    const veto = () => deny('Already packed');
    on('before.order.cancel', veto);
    try {
      await expect(
        transitionOrderStatus(order.id, 'cancelled')
      ).rejects.toMatchObject({ code: 'HOOK_BLOCKED' });
    } finally {
      off('before.order.cancel', veto);
    }
    expect(await statusOf(order.id)).toBe('paid');
  });

  it('is final: the order is not reopened and does not ship', async () => {
    const { order } = await insertStockedOrder();
    const shipment = await addShipment(order.id, {});
    await cancelOrder(order.id);

    await expect(updateOrderStatus(order.id, 'paid')).rejects.toMatchObject({
      code: 'INVALID_ORDER_STATUS_TRANSITION',
    });
    await expect(addShipment(order.id, {})).rejects.toMatchObject({
      code: 'ORDER_CLOSED',
    });
    await expect(markShipped(shipment.id)).rejects.toMatchObject({
      code: 'ORDER_CLOSED',
    });
    expect(await statusOf(order.id)).toBe('cancelled');
  });
});

describe('returns', () => {
  it('are refunded once when completed at the same time', async () => {
    const { order, line } = await insertStockedOrder();
    const record = await insertReturn(order.id, line.id, 'received');

    await inParallel(6, () => completeReturn(record.id));

    expect(provider.createRefund).toHaveBeenCalledTimes(1);
    expect(await refundsOf(order.id)).toMatchObject([
      { amountCents: 500, status: 'succeeded' },
    ]);
    expect((await db.query.return.findFirst())?.status).toBe('refunded');
  });

  it('are restocked once when received at the same time', async () => {
    const { order, line, variant } = await insertStockedOrder();
    const record = await insertReturn(order.id, line.id, 'approved');
    await inParallel(6, () => receiveReturn(record.id));
    expect(await stockOf(variant.id)).toBe(1);
  });

  it('can be completed again after the refund failed or got lost', async () => {
    const { order, line } = await insertStockedOrder({ totalCents: 600 });
    const record = await insertReturn(order.id, line.id, 'received');
    provider.createRefund.mockRejectedValueOnce(refusal('No funds'));
    await expect(completeReturn(record.id)).rejects.toMatchObject({
      code: 'REFUND_FAILED',
    });
    expect((await db.query.return.findFirst())?.status).toBe('received');

    provider.createRefund.mockRejectedValueOnce(new Error('timeout'));
    await expect(completeReturn(record.id)).rejects.toMatchObject({
      code: 'REFUND_UNCONFIRMED',
    });
    await completeReturn(record.id);

    expect(await refundsOf(order.id)).toMatchObject([
      { status: 'failed' },
      { status: 'succeeded', amountCents: 500 },
    ]);
  });

  it('refund at most what is left of the payment by default', async () => {
    const { order, line } = await insertStockedOrder({ totalCents: 800 });
    await createRefund(order.id, { amountCents: 500 });
    const first = await insertReturn(order.id, line.id, 'received');
    const second = await insertReturn(order.id, line.id, 'received');

    await expect(
      completeReturn(first.id, { refundAmountCents: 500 })
    ).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_REMAINING' });
    await completeReturn(first.id);
    expect((await refundsOf(order.id)).at(-1)?.amountCents).toBe(300);
    expectCalledWith(
      queueEmit,
      'return.completed',
      match.objectContaining({ amountCents: 300 })
    );

    await expect(completeReturn(second.id)).rejects.toMatchObject({
      code: 'REFUND_EXCEEDS_REMAINING',
    });
  });

  it('complete without a refund when the items were free', async () => {
    const { order, line } = await insertStockedOrder({}, { priceCents: 0 });
    const record = await insertReturn(order.id, line.id, 'received');
    await completeReturn(record.id);
    expect((await db.query.return.findFirst())?.status).toBe('refunded');
    expect(await refundsOf(order.id)).toEqual([]);
  });

  it('do not restock what cancelling put back', async () => {
    const { order, line, variant } = await insertStockedOrder(
      {},
      { quantity: 3, fulfilledQuantity: 1 }
    );
    const unshipped = await insertReturn(order.id, line.id, 'approved', 2);
    await cancelOrder(order.id);
    expect(await stockOf(variant.id)).toBe(2);

    await receiveReturn(unshipped.id);

    // The shipped unit came back; the other was in stock already.
    expect(await stockOf(variant.id)).toBe(3);
    await expect(
      requestReturn(order.id, {
        lines: [{ orderLineId: line.id, quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'INVALID_RETURN_QUANTITY' });
  });

  it('restock the parts of a bundle', async () => {
    const part = await insertStock(0);
    const bundle = await insertProduct({ productType: 'bundle' });
    const variant = await insertVariant({ productId: bundle.id });
    await insertRow(BundleItem, {
      bundleProductId: bundle.id,
      componentVariantId: part.id,
      quantity: 3,
    });
    const { order, line } = await insertStockedOrder(
      {},
      { variantId: variant.id }
    );
    const record = await insertReturn(order.id, line.id, 'approved');
    await receiveReturn(record.id);
    expect(await stockOf(part.id)).toBe(3);
  });
});
