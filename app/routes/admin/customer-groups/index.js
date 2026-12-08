// /admin/customer-groups: customer groups with search.

import { createController } from 'remix/router';

import { listCustomerGroups } from '#/core/pricing/index.server';

import { routes } from '#/routes';
import { AdminCustomerGroupsPage } from '#/ui/admin/customer-groups-page';
import { renderAdminPage } from '#/ui/admin/page.server';

export default createController(routes.admin.customerGroups, {
  actions: {
    async index(context) {
      const q = context.url.searchParams.get('q')?.trim() ?? '';
      const groups = await listCustomerGroups();
      const query = q.toLowerCase();
      const filtered = query
        ? groups.filter(
            (group) =>
              group.name.toLowerCase().includes(query) ||
              group.handle.toLowerCase().includes(query)
          )
        : groups;

      return renderAdminPage(context, AdminCustomerGroupsPage, {
        groups: filtered,
        total: filtered.length,
        q,
      });
    },
  },
});
