// Which order statuses a payment may still decide.

const AWAITING_PAYMENT_STATUSES = new Set(['pending', 'pending_payment']);

/**
 * Whether an order still waits for its payment. A payment event must not move
 * an order in any other status (paid, fulfilled, refunded, cancelled).
 *
 * @param {string | null | undefined} status
 * @returns {boolean}
 */
export function isAwaitingPayment(status) {
  return status != null && AWAITING_PAYMENT_STATUSES.has(status);
}
