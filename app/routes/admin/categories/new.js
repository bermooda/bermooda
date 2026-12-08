// /admin/categories/new: create a category (English name, slug, parent).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import {
  createCategoryFromAdminInput,
  loadCategoryAdminSelectOptions,
  parseCategoryCreateInput,
} from '#/core/catalog/admin/index.server.js';

import { routes } from '#/routes.js';
import { AdminCategoryEditorPage } from '#/ui/admin/categories-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const { allForSelect } = await loadCategoryAdminSelectOptions();
  return renderAdminPage(
    context,
    AdminCategoryEditorPage,
    { mode: 'create', allForSelect, actionData },
    { title: 'New category', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const parsed = parseCategoryCreateInput(await context.request.formData());
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });
  if (parsed.error) return fail(parsed.error);

  try {
    await createCategoryFromAdminInput(parsed.data);
  } catch (err) {
    const { error } = handleAdminActionError(err, {
      source: 'admin.categories.create',
      shape: 'error',
      userMessage: 'Could not create category.',
    });
    return fail(error);
  }
  return redirect(routes.admin.categories.index.href(), 302);
}

export default createController(routes.admin.categories.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
