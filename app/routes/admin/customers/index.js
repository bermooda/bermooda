// /admin/customers: the customer list with search and stats.

import { createController } from 'remix/router';

import { parseAdminUiPagination } from '#/libs/api/admin-ui/index.server.js';
import {
  countCustomersWithOrders,
  listCustomers,
} from '#/core/customers/index.server.js';

import { routes } from '#/routes.js';
import { AdminCustomersPage } from '#/ui/admin/customers-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.customers, {
  actions: {
    async index(context) {
      const { url } = context;
      const { page, limit: pageSize } = parseAdminUiPagination(
        url.searchParams,
        { limit: PAGE_SIZE }
      );
      const q = url.searchParams.get('q')?.trim() ?? '';

      const [{ customers, total }, withOrdersCount] = await Promise.all([
        listCustomers({ page, limit: pageSize, q, includeOrderCount: true }),
        countCustomersWithOrders(q),
      ]);

      return renderAdminPage(context, AdminCustomersPage, {
        rows: customers.map((c) => ({
          id: c.id,
          email: c.email,
          name: c.name ?? null,
          phone: c.phone ?? null,
          orderCount: c._count.orders,
          createdAt: c.createdAt.toISOString(),
        })),
        total,
        withOrdersCount,
        page,
        totalPages: Math.ceil(total / pageSize),
        q,
        search: url.search,
      });
    },
  },
});
