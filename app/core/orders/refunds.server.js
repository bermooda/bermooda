// app/core/orders/refunds.server.js
// Refund an order's payment. A refund is recorded before the provider is
// asked, so that no refund goes unrecorded and none is asked for twice.

import { and, eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { Order, Refund } from '#/libs/db/schema/index.server.js';
import { updateById } from '#/libs/db/update/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { isCentsAtCurrencyPrecision } from '#/core/currency/format.js';
import { emitBefore } from '#/core/events/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import {
  isClosedOrder,
  lockOrder,
  orderNotFound,
} from '#/core/orders/lock.server.js';
import {
  isOpenRefund,
  isRefundableOrder,
  refundableCents,
  REFUND_STATUS,
  sumRefunds,
} from '#/core/orders/refund-amounts.js';
import { restockUnshippedLines } from '#/core/orders/restock.server.js';
import { getProvider } from '#/core/payments/index.server.js';

/** Longer than any provider request takes, its retries included. */
const REQUEST_LIMIT_MS = 10 * 60 * 1000;

/** @typedef {typeof Refund.$inferSelect} RefundRow */
/** @typedef {typeof Order.$inferSelect} OrderRow */

/**
 * @param {string} code
 * @param {string} message
 * @param {number} [status]
 */
function refundError(code, message, status) {
  return Object.assign(new Error(message), {
    code,
    ...(status ? { status } : {}),
  });
}

function nothingLeft() {
  return refundError(
    'REFUND_EXCEEDS_REMAINING',
    'The payment of this order is already refunded in full.'
  );
}

/**
 * The provider that refunds the order's payment, or `null` when the merchant
 * returns the money and the refund is only recorded here.
 *
 * @param {OrderRow} order
 */
function refundProvider(order) {
  if (
    !order.paymentIntentId ||
    !order.paymentProvider ||
    order.paymentProvider === 'manual'
  ) {
    return null;
  }
  const provider = getProvider(order.paymentProvider);
  return typeof provider.createRefund === 'function' ? provider : null;
}

/**
 * The unfinished refund a new request repeats: the same amount and reason, or
 * the provider's id for that amount.
 *
 * @param {RefundRow[]} refunds
 * @param {{ amountCents: number, reason: string | null, providerRefundId: string | null }} request
 */
function findOpenRefund(refunds, { amountCents, reason, providerRefundId }) {
  return refunds.find(
    (refund) =>
      isOpenRefund(refund) &&
      refund.amountCents === amountCents &&
      (providerRefundId !== null || refund.reason === reason)
  );
}

/**
 * Whether a request is still working on the refund. One that takes this long
 * was cut off, by a restart for example.
 *
 * @param {RefundRow} refund
 */
function isInProgress(refund) {
  return (
    refund.status === REFUND_STATUS.processing &&
    Date.now() - refund.updatedAt.getTime() < REQUEST_LIMIT_MS
  );
}

/**
 * Record a refund as `processing`, which reserves its amount. Requests for one
 * order take turns, so together they can't exceed what was charged.
 *
 * @param {string} orderId
 * @param {{ amountCents: number, reason: string | null, providerRefundId: string | null }} request
 * @returns {Promise<RefundRow>}
 */
function reserveRefund(orderId, request) {
  const { amountCents, reason, providerRefundId } = request;

  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (!isRefundableOrder(order.status)) {
      throw refundError(
        'ORDER_NOT_PAID',
        'This order has not been paid, so there is nothing to refund.'
      );
    }

    const refunds = await tx.query.refund.findMany({ where: { orderId } });
    const known =
      providerRefundId !== null &&
      refunds.find((refund) => refund.providerRefundId === providerRefundId);
    if (known) return known;

    const open = findOpenRefund(refunds, request);
    if (open && isInProgress(open)) {
      throw refundError(
        'REFUND_IN_PROGRESS',
        'This refund is already being made. If it does not finish, try again in ten minutes.',
        409
      );
    }
    if (open) {
      return updateById(
        Refund,
        open.id,
        { status: REFUND_STATUS.processing },
        { client: tx }
      );
    }

    const remaining = refundableCents(order, refunds);
    if (remaining === 0) throw nothingLeft();
    if (amountCents > remaining) {
      throw refundError(
        'REFUND_EXCEEDS_REMAINING',
        `Only ${remaining} cents of this order's payment can still be refunded.`
      );
    }

    const [refund] = await tx
      .insert(Refund)
      .values({
        orderId,
        amountCents,
        reason,
        status: REFUND_STATUS.processing,
      })
      .returning();
    return refund;
  });
}

/**
 * Whether an error says for certain that no money moved: the provider refused
 * the request. After a timeout, a lost connection, a conflict with a request
 * still running or a server error, the refund may have been made.
 *
 * @param {any} err
 */
function isRefusal(err) {
  const status = err?.status ?? err?.statusCode;
  return status >= 400 && status < 500 && status !== 408 && status !== 409;
}

/**
 * Store a refund's outcome, once. A full refund closes the order: it becomes
 * `refunded`, and what has not shipped goes back in stock.
 *
 * @param {RefundRow} refund
 * @param {{ status: string, providerRefundId?: string | null }} outcome
 * @param {{ restoreInventory?: boolean }} [options]
 * @returns {Promise<RefundRow>}
 */
async function settleRefund(
  refund,
  { status, providerRefundId = null },
  { restoreInventory = true } = {}
) {
  const { orderId } = refund;

  const result = await db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    const [settled] = await tx
      .update(Refund)
      .set({ status, providerRefundId })
      .where(
        and(
          eq(Refund.id, refund.id),
          eq(Refund.status, REFUND_STATUS.processing)
        )
      )
      .returning();
    if (!settled) return null;
    if (status === REFUND_STATUS.failed) return { settled };

    const refunds = await tx.query.refund.findMany({ where: { orderId } });
    const done = refunds.filter((r) => !isOpenRefund(r));
    // Gift card, store credit and points only go back when the order is
    // cancelled, so an order paid with them stays open for that.
    const paidWithBalances =
      order.giftCardCents + order.storeCreditCents + order.loyaltyPointsCents >
      0;
    const closes =
      order.status !== 'refunded' &&
      sumRefunds(done) >= order.totalCents &&
      (order.status === 'cancelled' || !paidWithBalances);
    if (!closes) return { settled };

    if (restoreInventory && !isClosedOrder(order.status)) {
      await restockUnshippedLines(tx, order);
    }
    await tx
      .update(Order)
      .set({ status: 'refunded' })
      .where(eq(Order.id, orderId));
    return { settled, previousStatus: order.status };
  });

  // Another request stored the outcome first.
  if (!result) {
    return db.query.refund.findFirst({ where: { id: refund.id } });
  }

  if (status !== REFUND_STATUS.failed) {
    await queueEmit('payment.refunded', {
      refundId: refund.id,
      orderId,
      amountCents: refund.amountCents,
    });
  }
  if (result.previousStatus) {
    await queueEmit('order.updated', {
      orderId,
      previousStatus: result.previousStatus,
      status: 'refunded',
    });
  }
  return result.settled;
}

/**
 * Ask the provider for a recorded refund.
 *
 * @param {OrderRow} order
 * @param {RefundRow} refund
 * @param {{ createRefund: Function }} provider
 * @returns {Promise<{ status: string, providerRefundId: string | null }>}
 */
async function requestProviderRefund(order, refund, provider) {
  let result;
  try {
    result = await provider.createRefund({
      paymentIntentId: order.paymentIntentId,
      amountCents: refund.amountCents,
      reason: refund.reason ?? 'requested_by_customer',
      currency: order.currency,
      // The provider answers a repeated request with the first one's refund.
      idempotencyKey: `refund-${refund.id}`,
    });
    if (/^(failed|cancell?ed)$/i.test(result?.status ?? '')) {
      throw refundError('REFUND_REFUSED', `Refund ${result.status}`, 422);
    }
  } catch (err) {
    const refused = isRefusal(err);
    handleError(err, {
      source: 'core/orders/refunds createRefund',
      metadata: { orderId: order.id, refundId: refund.id, refused },
    });
    if (!refused) {
      await db
        .update(Refund)
        .set({ status: REFUND_STATUS.unconfirmed })
        .where(
          and(
            eq(Refund.id, refund.id),
            eq(Refund.status, REFUND_STATUS.processing)
          )
        );
      throw refundError(
        'REFUND_UNCONFIRMED',
        'The payment provider did not confirm the refund. Look for it at the provider first. If it is not there, send the same amount and reason again: that continues this refund.',
        502
      );
    }
    await settleRefund(refund, { status: REFUND_STATUS.failed });
    throw refundError(
      'REFUND_FAILED',
      `The payment provider refused the refund: ${err.message}`,
      502
    );
  }

  return {
    status: /^(pending|requires_action)$/i.test(result?.status ?? '')
      ? REFUND_STATUS.pending
      : REFUND_STATUS.succeeded,
    providerRefundId: result?.refundId ?? null,
  };
}

/**
 * The amount to refund for `reason`, at most `amountCents`: less when less of
 * the payment is left. Repeats the amount of an unfinished refund for the same
 * reason, so that `createRefund` continues it.
 *
 * @param {string} orderId
 * @param {{ amountCents: number, reason: string }} request
 * @returns {Promise<number>}
 */
export async function limitRefundAmount(orderId, { amountCents, reason }) {
  const order = await db.query.order.findFirst({
    where: { id: orderId },
    with: { refunds: true },
  });
  if (!order) throw orderNotFound();

  const open = order.refunds.find(
    (refund) => isOpenRefund(refund) && refund.reason === reason
  );
  if (open) return open.amountCents;
  // `createRefund` says that an unpaid order can't be refunded.
  if (!isRefundableOrder(order.status)) return amountCents;

  const remaining = refundableCents(order, order.refunds);
  if (amountCents > 0 && remaining === 0) throw nothingLeft();
  return Math.min(amountCents, remaining);
}

/**
 * Refund part or all of an order's payment.
 *
 * The amount can't exceed what was charged less earlier refunds. Refunding all
 * of it makes the order `refunded` and, unless `restoreInventory` is `false`,
 * puts unshipped items back in stock; a partial refund restocks nothing.
 *
 * The provider is asked unless `providerRefundId` names a refund already made
 * there. Sending the same amount and reason again after `REFUND_UNCONFIRMED`
 * continues that refund.
 *
 * @param {string} orderId
 * @param {{
 *   amountCents: number,
 *   reason?: string | null,
 *   providerRefundId?: string | null,
 *   restoreInventory?: boolean,
 * }} data
 * @returns {Promise<RefundRow>}
 */
export async function createRefund(
  orderId,
  { amountCents, reason, providerRefundId, restoreInventory = true } = {}
) {
  const order = await db.query.order.findFirst({
    where: { id: orderId },
    with: { lines: true },
  });
  if (!order) throw orderNotFound();

  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    !isCentsAtCurrencyPrecision(amountCents, order.currency)
  ) {
    throw refundError(
      'INVALID_REFUND_AMOUNT',
      `The refund amount must be a positive whole number of cents that ${order.currency} can pay out.`,
      400
    );
  }

  await emitBefore('refund.create', { orderId, order, amountCents, reason });

  const provider = providerRefundId ? null : refundProvider(order);
  const refund = await reserveRefund(orderId, {
    amountCents,
    reason: reason || null,
    providerRefundId: providerRefundId || null,
  });
  if (refund.status !== REFUND_STATUS.processing) return refund;

  const outcome = provider
    ? await requestProviderRefund(order, refund, provider)
    : { status: REFUND_STATUS.succeeded, providerRefundId };
  try {
    return await settleRefund(refund, outcome, { restoreInventory });
  } catch (err) {
    // The money moved. The refund stays `processing`, so that asking for it
    // again finds out and stores the outcome.
    logger.error(
      { err, orderId, refundId: refund.id, ...outcome },
      'Refund made, but its outcome could not be stored'
    );
    throw err;
  }
}
