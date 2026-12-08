// GET /api/admin/v1/orders — list orders
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonListResponse,
  parseAdminListPagination,
} from '#/libs/api/admin/index.server.js';
import { listOrders } from '#/core/orders/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams);
  const status = url.searchParams.get('status') ?? undefined;
  const customerId = url.searchParams.get('customerId') ?? undefined;

  const { orders, total } = await listOrders({
    page,
    limit,
    status,
    customerId,
  });
  return jsonListResponse('orders', { items: orders, total, page, limit });
}

export default createController(routes.api.admin.v1.orders, {
  actions: {
    index,
  },
});
