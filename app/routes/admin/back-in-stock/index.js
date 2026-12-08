// /admin/back-in-stock: back-in-stock subscriptions by status, searchable,
// removable.

import { createController } from 'remix/router';

import {
  deleteBackInStockSubscription,
  loadBackInStockAdminIndexData,
  parseDeleteSubscriptionFromForm,
} from '#/core/back-in-stock/index.server.js';

import { routes } from '#/routes.js';
import { AdminBackInStockPage } from '#/ui/admin/back-in-stock-page.jsx';
import { filterHref } from '#/ui/admin/filter-pills.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;
const TAB_KEYS = ['pending', 'notified', 'all'];

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const data = await loadBackInStockAdminIndexData({
    request: context.request,
    pageSize: PAGE_SIZE,
  });
  const { url } = context;
  return renderAdminPage(
    context,
    AdminBackInStockPage,
    {
      ...data,
      totalPages: Math.ceil(data.total / PAGE_SIZE),
      status: url.searchParams.get('status') ?? 'pending',
      statusFilters: TAB_KEYS.map((key) => ({
        value: key,
        href: filterHref(url, 'status', key),
      })),
      q: url.searchParams.get('q')?.trim() ?? '',
      search: url.search,
    },
    { title: 'Back in stock — Admin', status }
  );
}

export default createController(routes.admin.backInStock, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      try {
        const { id } = parseDeleteSubscriptionFromForm(formData);
        await deleteBackInStockSubscription(id);
      } catch {
        // The React page showed no error either; the list renders unchanged.
        return render(context, { status: 400 });
      }
      return redirectToList(context);
    },
  },
});
