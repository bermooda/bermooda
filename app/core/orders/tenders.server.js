// app/core/orders/tenders.server.js
// Give back the gift card, store credit and loyalty points an order used.

import { returnGiftCardRedemption } from '#/core/gift-cards/index.server.js';
import { earnLoyaltyPoints } from '#/core/loyalty/index.server.js';
import { sumRefunds } from '#/core/orders/refund-amounts.js';
import { issueStoreCredit } from '#/core/store-credit/index.server.js';

/**
 * What the customer paid that has not been given back, charge included.
 *
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 * @param {typeof import('#/libs/db/schema/index.server.js').Order.$inferSelect} order
 */
async function unreturnedCents(tx, order) {
  const refunds = await tx.query.refund.findMany({
    where: { orderId: order.id },
  });
  const returns = await tx.query.return.findMany({
    where: { orderId: order.id, storeCreditCents: { isNotNull: true } },
  });
  return (
    order.totalCents +
    order.giftCardCents +
    order.storeCreditCents +
    order.loyaltyPointsCents -
    sumRefunds(refunds) -
    returns.reduce((sum, record) => sum + (record.storeCreditCents ?? 0), 0)
  );
}

/**
 * Return the balances an order was paid with, from what the ledgers recorded
 * when it was placed. Refunds and return credits already given count: the
 * customer never gets back more than the order's value.
 *
 * Call it once per order, under its lock (`lockOrder`), in the transaction
 * that cancels it.
 *
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 * @param {typeof import('#/libs/db/schema/index.server.js').Order.$inferSelect} order
 */
export async function returnOrderTenders(tx, order) {
  let left = await unreturnedCents(tx, order);
  /** @param {number} cents */
  const take = (cents) => {
    const taken = Math.max(0, Math.min(cents, left));
    left -= taken;
    return taken;
  };
  const reference = {
    reason: `Order ${order.orderNumber} cancelled`,
    referenceType: 'order_cancelled',
    referenceId: order.id,
  };
  const redeemed = { referenceType: 'order', referenceId: order.id };

  // Customer before gift card: the order in which placing an order locks them.
  const debits = await tx.query.storeCreditLedger.findMany({
    where: { ...redeemed, amountCents: { lt: 0 } },
  });
  for (const debit of debits) {
    const amountCents = take(-debit.amountCents);
    if (amountCents > 0) {
      await issueStoreCredit(
        debit.customerId,
        { amountCents, ...reference },
        tx
      );
    }
  }

  // Points earned with the order share its reference; they are positive.
  const redemptions = await tx.query.loyaltyTransaction.findMany({
    where: { ...redeemed, points: { lt: 0 } },
  });
  for (const redemption of redemptions) {
    const cents = take(order.loyaltyPointsCents);
    const points = Math.floor(
      (-redemption.points * cents) / order.loyaltyPointsCents
    );
    if (points > 0) {
      await earnLoyaltyPoints(
        redemption.customerId,
        { points, ...reference },
        tx
      );
    }
  }

  const cardRedemptions = await tx.query.giftCardRedemption.findMany({
    where: { orderId: order.id, amountCents: { gt: 0 } },
  });
  for (const { giftCardId, amountCents } of cardRedemptions) {
    const cents = take(amountCents);
    if (cents > 0) {
      await returnGiftCardRedemption(
        giftCardId,
        { amountCents: cents, orderId: order.id },
        tx
      );
    }
  }
}
