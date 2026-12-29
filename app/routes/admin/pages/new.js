// /admin/pages/new: create a draft page (English title and slug).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  createPage,
  parseCreatePageInput,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPageEditorPage } from '#/ui/admin/pages-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminPageEditorPage,
    {
      mode: 'create',
      page: { status: 'draft' },
      locales: ['en'],
      translationMap: {},
      slugMap: {},
      actionData,
    },
    { heading: (t) => t('admin.pages.index.newButton'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  let page;
  try {
    const input = parseCreatePageInput({
      slug: formData.get('slug')?.toString().trim(),
      locale: 'en',
      translations: { title: formData.get('title')?.toString().trim() },
    });
    page = await createPage(input);
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin page create failed',
          source: 'admin/pages/new',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.pages.$id.show.href({ id: page.id }), 302);
}

export default createController(routes.admin.pages.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
