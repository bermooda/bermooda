// /admin/collections/new: create a manual or smart collection.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  createCollection,
  loadCollectionAdminEditorOptions,
  parseCollectionAdminForm,
} from '#/core/collections/index.server.js';

import { routes } from '#/routes.js';
import { AdminCollectionEditorPage } from '#/ui/admin/collections-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * The message for a failed save: the validation message, or a generic one
 * (logged and alerted) for anything unexpected.
 *
 * @param {any} err
 * @param {string} source
 */
function saveError(err, source) {
  if (err?.code === 'COLLECTION_INVALID') return err.message;
  return handleError(err, { message: 'Admin collection save failed', source })
    .data.error;
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const options = await loadCollectionAdminEditorOptions([]);
  return renderAdminPage(
    context,
    AdminCollectionEditorPage,
    { mode: 'create', ...options, actionData },
    { title: 'New Collection', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const input = parseCollectionAdminForm(await context.request.formData());
  let collection;
  try {
    collection = await createCollection(input);
  } catch (err) {
    const error = saveError(err, 'admin/collections/new');
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(
    routes.admin.collections.$id.show.href({ id: collection.id }),
    302
  );
}

export default createController(routes.admin.collections.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
