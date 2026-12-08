// app/core/orders/index.server.js
// Barrel re-exports for the orders domain (backward-compatible public API).

export { placeOrder, attachPaymentIntent } from '#/core/orders/place.server.js';

export {
  serializeOrderAdminDetail,
  getOrder,
  getOrderByOrderNumber,
  listOrders,
  loadOrdersAdminIndexData,
  loadOrderAdminDetailData,
  updateOrderStatus,
  transitionOrderStatus,
  updateOrderNotes,
  cancelOrder,
} from '#/core/orders/admin.server.js';

export {
  deriveFulfillmentStatus,
  syncOrderFulfillmentStatus,
  addShipment,
  markShipped,
  markDelivered,
} from '#/core/orders/fulfillment.server.js';

export { createRefund } from '#/core/orders/refunds.server.js';

export { registerPaymentEventHandlers } from '#/core/orders/payment-handlers.server.js';
