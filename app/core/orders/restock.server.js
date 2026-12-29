// app/core/orders/restock.server.js
// Put the unshipped items of a cancelled or refunded order back in stock.

import { eq, sql } from 'drizzle-orm';

import { OrderLine } from '#/libs/db/schema/index.server.js';
import { expandBundleInventoryItems } from '#/core/catalog/types/index.server.js';
import { incrementInventory } from '#/core/inventory/index.server.js';
import { inventoryItemsFromLines } from '#/core/inventory/items/index.js';

/**
 * Restock what an order still holds, as it closes. Shipped items are with the
 * customer and come back through a return, which restocks them itself; an order
 * marked fulfilled has shipped in full. The line's `returnedQuantity` counts
 * the units, so that a return can't restock them again.
 *
 * Call it once per order, under its lock (`lockOrder`), in the transaction
 * that closes it.
 *
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 * @param {{ id: string, status: string }} order with the status before it closes
 */
export async function restockUnshippedLines(tx, order) {
  if (order.status === 'fulfilled') return;

  const lines = await tx.query.orderLine.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: 'asc' },
  });
  const unshipped = lines
    .map((line) => ({
      id: line.id,
      variantId: line.variantId,
      quantity:
        line.quantity - Math.max(line.fulfilledQuantity, line.returnedQuantity),
    }))
    .filter((line) => line.quantity > 0);

  const items = await expandBundleInventoryItems(
    inventoryItemsFromLines(unshipped),
    tx
  );
  if (items.length > 0) await incrementInventory(items, tx);

  for (const line of unshipped) {
    await tx
      .update(OrderLine)
      .set({
        returnedQuantity: sql`${OrderLine.returnedQuantity} + ${line.quantity}`,
      })
      .where(eq(OrderLine.id, line.id));
  }
}
