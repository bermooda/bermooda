// /admin/categories/:id: edit a category's titles, slugs and SEO fields per
// locale.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import {
  loadCategoryAdminEditData,
  saveCategoryAdminForm,
} from '#/core/catalog/admin/index.server.js';

import { routes } from '#/routes.js';
import { AdminCategoryEditorPage } from '#/ui/admin/categories-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const data = await loadCategoryAdminEditData(context.params.id);
  if (!data) return renderStatusPage(context, 404);

  const title = data.category.enTitle || 'Edit category';
  return renderAdminPage(
    context,
    AdminCategoryEditorPage,
    {
      mode: 'edit',
      category: data.category,
      locales: data.locales,
      actionData,
    },
    { title: `${title} — Categories`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    await saveCategoryAdminForm(context.params.id, formData);
  } catch (err) {
    const { error } = handleAdminActionError(err, {
      source: 'admin.categories.edit',
      shape: 'error',
      userMessage: 'Could not save category.',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.categories.index.href(), 302);
}

export default createController(routes.admin.categories.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
