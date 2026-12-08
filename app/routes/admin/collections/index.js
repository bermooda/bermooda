// /admin/collections: collections with search.

import { createController } from 'remix/router';

import { parseAdminSearchParams } from '#/libs/api/admin-ui/index.server.js';
import { listCollections } from '#/core/collections/index.server.js';

import { routes } from '#/routes.js';
import { AdminCollectionsPage } from '#/ui/admin/collections-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.collections, {
  actions: {
    async index(context) {
      const { url } = context;
      const { page, q } = parseAdminSearchParams(url.searchParams, {
        limit: PAGE_SIZE,
      });
      const { collections, total } = await listCollections({
        page,
        limit: PAGE_SIZE,
        q: q || undefined,
      });

      return renderAdminPage(
        context,
        AdminCollectionsPage,
        {
          collections,
          total,
          page,
          totalPages: Math.ceil(total / PAGE_SIZE),
          q,
          search: url.search,
        },
        { title: 'Collections' }
      );
    },
  },
});
