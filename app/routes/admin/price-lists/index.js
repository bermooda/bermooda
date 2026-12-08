// /admin/price-lists: price lists with search.

import { createController } from 'remix/router';

import { listPriceLists } from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPriceListsPage } from '#/ui/admin/price-lists-page.jsx';

export default createController(routes.admin.priceLists, {
  actions: {
    async index(context) {
      const q = context.url.searchParams.get('q')?.trim() ?? '';
      const priceLists = await listPriceLists();
      const query = q.toLowerCase();
      const filtered = query
        ? priceLists.filter(
            (list) =>
              list.name.toLowerCase().includes(query) ||
              list.currency.toLowerCase().includes(query) ||
              list.customerGroup?.name?.toLowerCase().includes(query)
          )
        : priceLists;

      return renderAdminPage(context, AdminPriceListsPage, {
        priceLists: filtered,
        total: filtered.length,
        q,
      });
    },
  },
});
