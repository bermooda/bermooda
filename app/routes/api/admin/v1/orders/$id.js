// GET /api/admin/v1/orders/:id — get order
// PATCH /api/admin/v1/orders/:id — update order status
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  jsonResourceOr404,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import { getOrder, updateOrderStatus } from '#/core/orders/index.server.js';

import { routes } from '#/routes.js';

async function show({ params }) {
  const order = await getOrder(params.id);
  return jsonResourceOr404('order', order, { message: 'Order not found' });
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  const { status } = parsed.body;
  if (!status) {
    return Response.json({ error: 'status is required' }, { status: 400 });
  }

  try {
    const order = await updateOrderStatus(params.id, status);
    return Response.json({ order });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.admin.v1.orders.$id, {
  actions: {
    show,
    update,
  },
});
