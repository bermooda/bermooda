// /admin/subscriptions: the subscription plans.

import { createController } from 'remix/router';

import { parseAdminSearchParams } from '#/libs/api/admin-ui/index.server.js';
import { loadSubscriptionPlanAdminData } from '#/core/subscriptions/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminSubscriptionsPage } from '#/ui/admin/subscriptions-page.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.subscriptions, {
  actions: {
    async index(context) {
      const { url } = context;
      const { page } = parseAdminSearchParams(url.searchParams, {
        limit: PAGE_SIZE,
      });
      const data = await loadSubscriptionPlanAdminData({
        page,
        limit: PAGE_SIZE,
      });

      return renderAdminPage(context, AdminSubscriptionsPage, {
        plans: data.plans,
        total: data.total,
        page: data.page,
        totalPages: Math.ceil(data.total / PAGE_SIZE),
        search: url.search,
      });
    },
  },
});
