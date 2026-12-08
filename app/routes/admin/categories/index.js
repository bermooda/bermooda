// /admin/categories: the category tree; delete and reorder siblings.

import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import {
  deleteCategoryRecursive,
  loadCategoryAdminTreeData,
  setCategorySiblingOrder,
} from '#/core/catalog/admin/index.server.js';

import { routes } from '#/routes.js';
import { AdminCategoriesPage } from '#/ui/admin/categories-page.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const { tree } = await loadCategoryAdminTreeData();
  return renderAdminPage(context, AdminCategoriesPage, { tree }, { status });
}

/**
 * @param {FormData} formData
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function runIntent(formData) {
  const intent = formData.get('intent')?.toString();

  if (intent === 'delete') {
    const id = formData.get('id')?.toString();
    if (!id) return { ok: false, error: 'Missing id.' };
    try {
      await deleteCategoryRecursive(id);
    } catch (err) {
      return handleAdminActionError(err, {
        source: 'admin.categories.delete',
        intent,
        userMessage: 'Could not delete category.',
      });
    }
    return { ok: true };
  }

  if (intent === 'reorder') {
    const parentId = formData.get('parentId')?.toString() || null;
    const orderRaw = formData.get('order')?.toString();
    if (!orderRaw) return { ok: false, error: 'Missing order.' };

    let orderedIds;
    try {
      orderedIds = JSON.parse(orderRaw);
    } catch {
      return { ok: false, error: 'Invalid order.' };
    }
    if (!Array.isArray(orderedIds)) {
      return { ok: false, error: 'Invalid order.' };
    }

    try {
      await setCategorySiblingOrder(parentId, orderedIds);
    } catch (err) {
      return handleAdminActionError(err, {
        source: 'admin.categories.reorder',
        intent,
        knownCodes: {
          INVALID_ORDER: { ok: false, error: 'Invalid category order.' },
        },
        userMessage: 'Could not reorder category.',
      });
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unknown intent.' };
}

export default createController(routes.admin.categories, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const result = await runIntent(await context.request.formData());
      // The React list showed no error either; it renders unchanged.
      if (!result.ok) return render(context, { status: 400 });
      return redirectToList(context);
    },
  },
});
