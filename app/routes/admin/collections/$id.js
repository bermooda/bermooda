// /admin/collections/:id: edit, publish or delete a collection.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  deleteCollection,
  getCollection,
  loadCollectionAdminEditorOptions,
  parseCollectionAdminForm,
  updateCollection,
} from '#/core/collections/index.server.js';

import { routes } from '#/routes.js';
import { AdminCollectionEditorPage } from '#/ui/admin/collections-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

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
 * @param {{ actionData?: { ok?: boolean, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const collection = await getCollection(context.params.id);
  if (!collection) return renderStatusPage(context, 404);

  const options = await loadCollectionAdminEditorOptions(
    collection.productIds ?? []
  );
  return renderAdminPage(
    context,
    AdminCollectionEditorPage,
    { mode: 'edit', collection, ...options, actionData },
    { title: `${collection.title ?? 'Edit collection'} — Collections`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (formData.get('intent')?.toString() === 'delete') {
    try {
      await deleteCollection(id);
    } catch (err) {
      return fail(
        handleError(err, {
          message: 'Admin collection delete failed',
          source: 'admin/collections/:id',
        }).data.error
      );
    }
    return redirect(routes.admin.collections.index.href(), 302);
  }

  try {
    await updateCollection(id, {
      ...parseCollectionAdminForm(formData),
      published: formData.get('published') === 'on',
    });
  } catch (err) {
    if (err?.code === 'COLLECTION_NOT_FOUND') {
      return renderStatusPage(context, 404);
    }
    return fail(saveError(err, 'admin/collections/:id'));
  }
  return render(context, { actionData: { ok: true } });
}

export default createController(routes.admin.collections.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
