// /admin/orders: the order list with status stats, search and a status
// filter.

import { createController } from 'remix/router';

import { loadOrdersAdminIndexData } from '#/core/orders/index.server.js';

import { routes } from '#/routes.js';
import { AdminOrdersPage } from '#/ui/admin/orders-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.orders, {
  actions: {
    async index(context) {
      const data = await loadOrdersAdminIndexData(context.request, {
        pageSize: PAGE_SIZE,
      });
      return renderAdminPage(context, AdminOrdersPage, {
        ...data,
        search: context.url.search,
      });
    },
  },
});
