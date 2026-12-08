// /admin/menus: edit a navigation menu (`?handle=main|footer|sub-header`):
// its title and its items (label, URL, page or category, new tab), in order.

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  loadMenuEditorData,
  parseMenuFormInput,
  upsertMenu,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';
import { AdminMenusPage } from '#/ui/admin/menus-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const handle = context.url.searchParams.get('handle') || 'main';
  const data = await loadMenuEditorData(handle);
  return renderAdminPage(
    context,
    AdminMenusPage,
    { ...data, actionData },
    { status }
  );
}

export default createController(routes.admin.menus, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const { handle, title, items } = parseMenuFormInput(
        await context.request.formData()
      );
      try {
        await upsertMenu(handle, { title, items });
      } catch (err) {
        handleError(err, {
          message: 'Admin menu save failed',
          source: 'admin/menus',
        });
        // The React page had no error message either.
        return render(context, { status: 400 });
      }
      return render(context, { actionData: { ok: true } });
    },
  },
});
