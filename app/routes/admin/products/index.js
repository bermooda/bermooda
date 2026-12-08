// /admin/products: the product list, with search and paging.

import { createController } from 'remix/router';

import { parseAdminSearchParams } from '#/libs/api/admin-ui/index.server.js';
import { loadProductsAdminIndexData } from '#/core/catalog/admin/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminProductsPage } from '#/ui/admin/products-page.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.products, {
  actions: {
    async index(context) {
      const { url } = context;
      const { page, q } = parseAdminSearchParams(url.searchParams, {
        limit: PAGE_SIZE,
      });
      const data = await loadProductsAdminIndexData({
        page,
        limit: PAGE_SIZE,
        q,
      });
      return renderAdminPage(context, AdminProductsPage, {
        ...data,
        search: url.search,
      });
    },
  },
});
