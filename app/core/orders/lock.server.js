// app/core/orders/lock.server.js
// Refunds, cancellation, shipping and returns of one order take turns.

import { eq } from 'drizzle-orm';

import { Order } from '#/libs/db/schema/index.server.js';

/** Statuses of orders that ended: their stock went back, nothing ships. */
const CLOSED_ORDER_STATUSES = new Set(['cancelled', 'refunded']);

/**
 * Whether an order was cancelled or refunded in full.
 *
 * @param {string} status
 * @returns {boolean}
 */
export function isClosedOrder(status) {
  return CLOSED_ORDER_STATUSES.has(status);
}

/**
 * Lock an order until the transaction ends and return it as it is now. Call it
 * before a transaction reads what it checks: the write is what makes other
 * transactions wait, on SQLite and Postgres.
 *
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 * @param {string} orderId
 * @returns {Promise<typeof Order.$inferSelect>}
 */
export async function lockOrder(tx, orderId) {
  const [order] = await tx
    .update(Order)
    .set({ updatedAt: new Date() })
    .where(eq(Order.id, orderId))
    .returning();
  if (!order) throw orderNotFound();
  return order;
}

/** @returns {Error} */
export function orderNotFound() {
  return Object.assign(new Error('ORDER_NOT_FOUND'), {
    code: 'ORDER_NOT_FOUND',
    status: 404,
  });
}
