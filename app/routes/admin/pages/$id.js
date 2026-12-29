// /admin/pages/:id: edit a page per locale (status, title, slug, body, SEO)
// or delete it.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  deletePage,
  loadPageEditorData,
  parsePageFormInput,
  updatePage,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPageEditorPage } from '#/ui/admin/pages-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok?: boolean, error?: string },
 *   locale?: string,
 *   status?: number,
 * }} [submission] `locale`: the locale the form was posted in, shown again
 */
async function render(context, { actionData, locale, status } = {}) {
  let data;
  try {
    data = await loadPageEditorData(context.params.id);
  } catch (err) {
    if (err?.code === 'NOT_FOUND') return renderStatusPage(context, 404);
    throw err;
  }
  const activeLocale =
    locale && data.locales.includes(locale) ? locale : data.locales[0];

  return renderAdminPage(
    context,
    AdminPageEditorPage,
    { mode: 'edit', ...data, activeLocale, actionData },
    {
      heading:
        data.translationMap[data.locales[0]]?.title ||
        data.slugMap[data.locales[0]],
      status,
    }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  const locale = formData.get('locale')?.toString();

  try {
    const input = parsePageFormInput(formData);
    if (input.intent === 'delete') {
      await deletePage(id);
      return redirect(routes.admin.pages.index.href(), 302);
    }
    await updatePage(id, input);
  } catch (err) {
    if (err?.code === 'NOT_FOUND') return renderStatusPage(context, 404);
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin page save failed',
          source: 'admin/pages/:id',
        }).data.error;
    return render(context, { actionData: { error }, locale, status: 400 });
  }
  return render(context, { actionData: { ok: true }, locale });
}

export default createController(routes.admin.pages.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
