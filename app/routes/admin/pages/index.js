// /admin/pages: CMS pages with search and status filters.

import { createController } from 'remix/router';

import { listPagesAdmin } from '#/core/content/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPagesPage } from '#/ui/admin/pages-page.jsx';

const STATUS_KEYS = ['all', 'draft', 'published'];

/**
 * A status pill's link: the list URL with that status ("all" drops the
 * filter), back on the first page.
 *
 * @param {URL} url
 * @param {string} status
 */
function statusHref(url, status) {
  const params = new URLSearchParams(url.search);
  if (status === 'all') params.delete('status');
  else params.set('status', status);
  params.delete('page');
  const query = params.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

export default createController(routes.admin.pages, {
  actions: {
    async index(context) {
      const { url } = context;
      const data = await listPagesAdmin(url.searchParams);
      return renderAdminPage(context, AdminPagesPage, {
        ...data,
        statusFilters: STATUS_KEYS.map((key) => ({
          value: key,
          href: statusHref(url, key),
        })),
        search: url.search,
      });
    },
  },
});
