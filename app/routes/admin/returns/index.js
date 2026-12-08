// /admin/returns: the returns with a status filter.

import { createController } from 'remix/router';

import {
  listReturns,
  parseReturnListParams,
  RETURN_STATUSES,
} from '#/core/returns/index.server';

import { routes } from '#/routes';
import { filterHref } from '#/ui/admin/filter-pills';
import { renderAdminPage } from '#/ui/admin/page.server';
import { AdminReturnsPage } from '#/ui/admin/returns-page';

const PAGE_SIZE = 20;

export default createController(routes.admin.returns, {
  actions: {
    async index(context) {
      const { url } = context;
      const params = parseReturnListParams(url.searchParams);
      const result = await listReturns({ ...params, limit: PAGE_SIZE });

      return renderAdminPage(context, AdminReturnsPage, {
        returns: result.returns,
        total: result.total,
        page: result.page,
        totalPages: Math.ceil(result.total / PAGE_SIZE),
        status: params.status ?? '',
        statusFilters: ['', ...RETURN_STATUSES].map((value) => ({
          value,
          href: filterHref(url, 'status', value),
        })),
        search: url.search,
      });
    },
  },
});
