// app/core/orders/refund-amounts.js
// How much of an order's payment can still be refunded.

/**
 * Refund statuses:
 * - `processing`: recorded, and being asked for at the provider
 * - `unconfirmed`: the provider's answer was lost; it may have been made
 * - `pending`: accepted by the provider, not settled
 * - `succeeded`
 * - `failed`: the provider refused it; no money moved
 */
export const REFUND_STATUS = {
  processing: 'processing',
  unconfirmed: 'unconfirmed',
  pending: 'pending',
  succeeded: 'succeeded',
  failed: 'failed',
};

/**
 * Whether it is not known yet if a refund was made.
 *
 * @param {{ status: string }} refund
 * @returns {boolean}
 */
export function isOpenRefund({ status }) {
  return (
    status === REFUND_STATUS.processing || status === REFUND_STATUS.unconfirmed
  );
}

/**
 * Orders whose payment can be refunded. A cancelled order may have been paid:
 * cancelling does not refund the payment.
 */
const REFUNDABLE_ORDER_STATUSES = new Set([
  'confirmed',
  'paid',
  'fulfilled',
  'cancelled',
  'refunded',
]);

/**
 * @param {string} status
 * @returns {boolean}
 */
export function isRefundableOrder(status) {
  return REFUNDABLE_ORDER_STATUSES.has(status);
}

/**
 * The total of an order's refunds. One whose outcome is unknown counts.
 *
 * @param {Array<{ amountCents: number, status: string }>} refunds
 * @returns {number}
 */
export function sumRefunds(refunds) {
  return refunds
    .filter((refund) => refund.status !== REFUND_STATUS.failed)
    .reduce((sum, refund) => sum + refund.amountCents, 0);
}

/**
 * What was charged for an order, less its refunds. Gift card, store credit and
 * loyalty points are not part of the charge.
 *
 * @param {{ status: string, totalCents: number }} order
 * @param {Array<{ amountCents: number, status: string }>} refunds
 * @returns {number}
 */
export function refundableCents(order, refunds) {
  if (!isRefundableOrder(order.status)) return 0;
  return Math.max(0, order.totalCents - sumRefunds(refunds));
}
