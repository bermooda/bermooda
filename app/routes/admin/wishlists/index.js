// /admin/wishlists: customers' wishlist items, searchable, removable.

import { createController } from 'remix/router';

import {
  deleteWishlistItem,
  loadWishlistAdminIndexData,
  parseDeleteWishlistItemFromForm,
} from '#/core/wishlists/index.server.js';

import { routes } from '#/routes.js';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminWishlistsPage } from '#/ui/admin/wishlists-page.jsx';

const PAGE_SIZE = 20;

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const data = await loadWishlistAdminIndexData({
    request: context.request,
    pageSize: PAGE_SIZE,
  });
  return renderAdminPage(
    context,
    AdminWishlistsPage,
    {
      ...data,
      totalPages: Math.ceil(data.total / PAGE_SIZE),
      q: context.url.searchParams.get('q')?.trim() ?? '',
      search: context.url.search,
    },
    { title: 'Wishlists — Admin', status }
  );
}

export default createController(routes.admin.wishlists, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      try {
        const { id } = parseDeleteWishlistItemFromForm(formData);
        await deleteWishlistItem(id);
      } catch {
        // The React page showed no error either; the list renders unchanged.
        return render(context, { status: 400 });
      }
      return redirectToList(context);
    },
  },
});
