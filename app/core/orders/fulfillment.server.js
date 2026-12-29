// app/core/orders/fulfillment.server.js
// Shipment creation and fulfillment status sync.

import { eq, sql } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  Order,
  OrderLine,
  Shipment,
  ShipmentLine,
} from '#/libs/db/schema/index.server.js';
import { emitBefore } from '#/core/events/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import { updateOrderStatus } from '#/core/orders/admin.server.js';
import { isClosedOrder, lockOrder } from '#/core/orders/lock.server.js';

/**
 * Derive fulfillment status from order line quantities.
 * @param {Array<{ quantity: number, fulfilledQuantity: number }>} lines
 * @returns {'unfulfilled'|'partial'|'fulfilled'}
 */
export function deriveFulfillmentStatus(lines) {
  if (!lines?.length) return 'unfulfilled';

  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0);
  const fulfilledQty = lines.reduce(
    (sum, l) => sum + (l.fulfilledQuantity ?? 0),
    0
  );

  if (fulfilledQty === 0) return 'unfulfilled';
  if (fulfilledQty >= totalQty) return 'fulfilled';
  return 'partial';
}

/**
 * Sync order status from fulfillment state.
 * @param {string} orderId
 * @param {import('#/libs/db/client.server.js').Transaction} [tx]
 * @returns {Promise<void>}
 */
export async function syncOrderFulfillmentStatus(orderId, tx) {
  const client = tx ?? db;
  const order = await client.query.order.findFirst({
    where: { id: orderId },
    with: { lines: true },
  });

  if (!order) return;

  const fulfillment = deriveFulfillmentStatus(order.lines);

  if (
    fulfillment === 'fulfilled' &&
    ['paid', 'confirmed'].includes(order.status)
  ) {
    if (tx) {
      await client
        .update(Order)
        .set({ status: 'fulfilled' })
        .where(eq(Order.id, orderId));
      await queueEmit('order.updated', {
        orderId,
        previousStatus: order.status,
        status: 'fulfilled',
      });
    } else {
      await updateOrderStatus(orderId, 'fulfilled');
    }

    await queueEmit('order.fulfilled', {
      orderId,
      status: 'fulfilled',
    });
  }
}

/**
 * @param {object[]} orderLines
 * @param {Array<{ orderLineId: string, quantity: number }>} requestedLines
 */
function validateShipmentLines(orderLines, requestedLines) {
  const lineMap = new Map(orderLines.map((l) => [l.id, l]));

  for (const req of requestedLines) {
    const orderLine = lineMap.get(req.orderLineId);
    if (!orderLine) {
      throw new Error('INVALID_ORDER_LINE');
    }

    const remaining = orderLine.quantity - (orderLine.fulfilledQuantity ?? 0);

    if (req.quantity <= 0 || req.quantity > remaining) {
      throw new Error('INVALID_SHIPMENT_QUANTITY');
    }
  }
}

/**
 * A cancelled or refunded order gave back its stock: nothing may ship.
 *
 * @param {{ status: string }} order
 */
function assertShippable({ status }) {
  if (isClosedOrder(status)) {
    throw Object.assign(
      new Error('This order is cancelled or refunded and can no longer ship.'),
      { code: 'ORDER_CLOSED', status: 409 }
    );
  }
}

/**
 * Create a Shipment record for an order with optional per-line quantities.
 * @param {string} orderId
 * @param {{
 *   carrier?: string,
 *   trackingNumber?: string,
 *   trackingUrl?: string,
 *   lines?: Array<{ orderLineId: string, quantity: number }>,
 * }} data
 * @returns {Promise<object>} created Shipment
 */
export async function addShipment(orderId, data = {}) {
  const order = await db.query.order.findFirst({
    where: { id: orderId },
    with: { lines: true },
  });

  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  assertShippable(order);

  const shipmentLines = data.lines ?? [];

  if (shipmentLines.length > 0) {
    validateShipmentLines(order.lines, shipmentLines);
  }

  await emitBefore('shipment.create', { orderId, order, data });

  const shipment = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(Shipment)
      .values({
        orderId,
        carrier: data.carrier ?? null,
        trackingNumber: data.trackingNumber ?? null,
        trackingUrl: data.trackingUrl ?? null,
      })
      .returning();

    for (const line of shipmentLines) {
      await tx.insert(ShipmentLine).values({
        shipmentId: created.id,
        orderLineId: line.orderLineId,
        quantity: line.quantity,
      });
    }

    return tx.query.shipment.findFirst({
      where: { id: created.id },
      with: { lines: { with: { orderLine: true } } },
    });
  });

  await queueEmit('shipment.created', { shipmentId: shipment.id, orderId });

  return shipment;
}

/**
 * Mark a shipment as shipped.
 * @param {string} shipmentId
 * @param {{ carrier?: string, trackingNumber?: string, trackingUrl?: string }} data
 * @returns {Promise<object>} updated Shipment
 */
export async function markShipped(
  shipmentId,
  { carrier, trackingNumber, trackingUrl } = {}
) {
  const shipment = await db.query.shipment.findFirst({
    where: { id: shipmentId },
    with: { lines: true, order: { with: { lines: true } } },
  });

  if (!shipment) {
    throw new Error('SHIPMENT_NOT_FOUND');
  }

  await emitBefore('shipment.ship', {
    shipmentId,
    orderId: shipment.orderId,
    shipment,
    order: shipment.order,
    data: { carrier, trackingNumber, trackingUrl },
  });

  const updateData = {
    status: 'shipped',
    shippedAt: new Date(),
  };

  if (carrier !== undefined) updateData.carrier = carrier;
  if (trackingNumber !== undefined) updateData.trackingNumber = trackingNumber;
  if (trackingUrl !== undefined) updateData.trackingUrl = trackingUrl;

  const updated = await db.transaction(async (tx) => {
    assertShippable(await lockOrder(tx, shipment.orderId));

    const row = oneRow(
      await tx
        .update(Shipment)
        .set(updateData)
        .where(eq(Shipment.id, shipmentId))
        .returning(),
      'Shipment not found'
    );
    const result = {
      ...row,
      lines: await tx.query.shipmentLine.findMany({ where: { shipmentId } }),
    };

    const linesToFulfill =
      result.lines.length > 0
        ? result.lines
        : shipment.order.lines.map((ol) => ({
            orderLineId: ol.id,
            quantity: ol.quantity - (ol.fulfilledQuantity ?? 0),
          }));

    for (const line of linesToFulfill) {
      if (line.quantity <= 0) continue;

      await tx
        .update(OrderLine)
        .set({
          fulfilledQuantity: sql`${OrderLine.fulfilledQuantity} + ${line.quantity}`,
        })
        .where(eq(OrderLine.id, line.orderLineId));

      if (result.lines.length === 0) {
        await tx.insert(ShipmentLine).values({
          shipmentId,
          orderLineId: line.orderLineId,
          quantity: line.quantity,
        });
      }
    }

    await syncOrderFulfillmentStatus(shipment.orderId, tx);

    return result;
  });

  await queueEmit('shipment.shipped', {
    shipmentId,
    orderId: shipment.orderId,
    carrier: updated.carrier,
    trackingNumber: updated.trackingNumber,
    trackingUrl: updated.trackingUrl,
  });

  return updated;
}

/**
 * Mark a shipment as delivered.
 * @param {string} shipmentId
 * @returns {Promise<object>} updated Shipment
 */
export async function markDelivered(shipmentId) {
  const existing = await db.query.shipment.findFirst({
    where: { id: shipmentId },
  });

  if (!existing) {
    throw new Error('SHIPMENT_NOT_FOUND');
  }

  await emitBefore('shipment.deliver', {
    shipmentId,
    orderId: existing.orderId,
    shipment: existing,
  });

  const [shipment] = await db
    .update(Shipment)
    .set({ status: 'delivered', deliveredAt: new Date() })
    .where(eq(Shipment.id, shipmentId))
    .returning();

  await queueEmit('shipment.delivered', {
    shipmentId,
    orderId: shipment.orderId,
  });

  return shipment;
}
