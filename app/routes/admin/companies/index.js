// /admin/companies: B2B company accounts with search.

import { createController } from 'remix/router';

import { parseAdminSearchParams } from '#/libs/api/admin-ui/index.server';
import { loadCompanyAdminIndexData } from '#/core/b2b/index.server';

import { routes } from '#/routes';
import { AdminCompaniesPage } from '#/ui/admin/companies-page';
import { renderAdminPage } from '#/ui/admin/page.server';

const PAGE_SIZE = 20;

export default createController(routes.admin.companies, {
  actions: {
    async index(context) {
      const { url } = context;
      const { page, q } = parseAdminSearchParams(url.searchParams, {
        limit: PAGE_SIZE,
      });
      const data = await loadCompanyAdminIndexData({
        page,
        limit: PAGE_SIZE,
        ...(q ? { q } : {}),
      });

      return renderAdminPage(context, AdminCompaniesPage, {
        companies: data.companies,
        total: data.total,
        page: data.page,
        totalPages: Math.ceil(data.total / PAGE_SIZE),
        q,
        search: url.search,
      });
    },
  },
});
