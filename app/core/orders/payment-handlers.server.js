// app/core/orders/payment-handlers.server.js
// Domain-event subscribers for payment lifecycle → order status.

import { and, eq, isNull } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { Order } from '#/libs/db/schema/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { centsToMinorUnits } from '#/core/currency/format.js';
import { queueEmit } from '#/core/events/job.server.js';
import { cancelOrder } from '#/core/orders/admin.server.js';
import { isAwaitingPayment } from '#/core/orders/payment-status.js';

const HANDLER_SOURCE = 'core/orders/payment-handlers';

/**
 * Whether a payment covers the order. Compared in the currency's minor units,
 * which is what providers charge. Providers that report no amount and currency
 * are taken at their word.
 *
 * @param {{ totalCents: number, currency: string }} order
 * @param {{ amount?: number, currency?: string }} payment
 */
function paymentMatchesOrder(order, { amount, currency }) {
  if (amount == null || !currency) return true;
  return (
    currency.toUpperCase() === order.currency.toUpperCase() &&
    centsToMinorUnits(amount, order.currency) ===
      centsToMinorUnits(order.totalCents, order.currency)
  );
}

/**
 * Confirm the order a payment is for. Events can arrive twice, late and out of
 * order: only an order that awaits payment is confirmed. Money that arrives
 * for a cancelled order, or in the wrong amount, is alerted for the merchant
 * to refund or resolve.
 *
 * @param {{ orderId: string, amount?: number, currency?: string, paymentIntentId?: string }} payment
 * @returns {Promise<void>}
 */
async function confirmPaidOrder(payment) {
  const { orderId, paymentIntentId } = payment;

  // Kept for every order the money was taken for, so it can be refunded.
  if (paymentIntentId) {
    await db
      .update(Order)
      .set({ paymentIntentId })
      .where(and(eq(Order.id, orderId), isNull(Order.paymentIntentId)));
  }

  const order = await db.query.order.findFirst({
    where: { id: orderId },
    columns: {
      orderNumber: true,
      status: true,
      totalCents: true,
      currency: true,
    },
  });
  if (!order) throw new Error('Payment received for an unknown order');

  if (order.status === 'cancelled') {
    throw new Error('Payment received for a cancelled order');
  }

  if (!isAwaitingPayment(order.status)) {
    logger.info(
      { orderId, status: order.status },
      'payment.succeeded ignored: order already paid'
    );
    return;
  }

  if (!paymentMatchesOrder(order, payment)) {
    throw new Error('Payment does not match the order total');
  }

  const [confirmed] = await db
    .update(Order)
    .set({ status: 'confirmed' })
    .where(and(eq(Order.id, orderId), eq(Order.status, order.status)))
    .returning({ id: Order.id });
  // Another event or the merchant changed the status since the read above.
  if (!confirmed) return confirmPaidOrder(payment);

  await queueEmit('order.updated', {
    orderId,
    previousStatus: order.status,
    status: 'confirmed',
  });
  await queueEmit('order.confirmed', {
    orderId,
    orderNumber: order.orderNumber,
  });
  logger.info({ orderId }, 'payment.succeeded → order confirmed');
}

/**
 * Cancel the order of a failed or expired payment, unless it was paid (or
 * cancelled) in the meantime.
 *
 * @param {{ orderId: string }} payment
 */
async function cancelUnpaidOrder({ orderId }) {
  const order = await db.query.order.findFirst({
    where: { id: orderId },
    columns: { status: true },
  });
  if (!order) throw new Error('Payment failed for an unknown order');

  if (!isAwaitingPayment(order.status)) {
    logger.info(
      { orderId, status: order.status },
      'payment.failed ignored: order does not await payment'
    );
    return;
  }

  await cancelOrder(orderId);
  logger.info({ orderId }, 'payment.failed → order cancelled');
}

/**
 * Register domain-event subscribers for payment lifecycle events.
 * Called once from bootstrap.server.js.
 *
 * W0-4:
 *   payment.succeeded → mark order 'confirmed' + emit order.confirmed
 *   payment.failed    → cancel order (restores inventory) + mark 'cancelled'
 *
 * @param {{ on: Function }} events
 */
export function registerPaymentEventHandlers({ on }) {
  on('payment.succeeded', async (payload) => {
    if (!payload.orderId) return;
    try {
      await confirmPaidOrder(payload);
    } catch (err) {
      handleError(err, {
        source: `${HANDLER_SOURCE} payment.succeeded`,
        metadata: {
          orderId: payload.orderId,
          paymentIntentId: payload.paymentIntentId,
          amount: payload.amount,
          currency: payload.currency,
        },
      });
    }
  });

  on('payment.failed', async (payload) => {
    if (!payload.orderId) return;
    try {
      await cancelUnpaidOrder(payload);
    } catch (err) {
      handleError(err, {
        source: `${HANDLER_SOURCE} payment.failed`,
        metadata: { orderId: payload.orderId },
      });
    }
  });
}
