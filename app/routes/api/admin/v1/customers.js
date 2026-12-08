// GET /api/admin/v1/customers — list customers
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonListResponse,
  parseAdminListPagination,
} from '#/libs/api/admin/index.server.js';
import { listCustomers } from '#/core/customers/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams);
  const q = url.searchParams.get('q') ?? undefined;

  const { customers, total } = await listCustomers({ page, limit, q });

  return jsonListResponse('customers', {
    items: customers,
    total,
    page,
    limit,
  });
}

export default createController(routes.api.admin.v1.customers, {
  actions: {
    index,
  },
});
