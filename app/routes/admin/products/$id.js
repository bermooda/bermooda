// /admin/products/:id: the product editor (translations, options, variant
// prices, categories, media), publishing and deleting.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import {
  handleAdminActionError,
  isDomainError,
} from '#/libs/api/admin-ui/index.server.js';
import { isRecordNotFound } from '#/libs/db/errors/index.server.js';
import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server.js';
import {
  loadAdminProductEditorContext,
  persistAdminProduct,
} from '#/core/catalog/admin-product-form.server.js';
import { loadAdminProductEditorData } from '#/core/catalog/admin/index.server.js';
import {
  deleteProduct,
  detachMedia,
  uploadProductMedia,
} from '#/core/catalog/index.server.js';
import { UPLOAD_ERRORS } from '#/core/storage/errors.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminProductEditorPage } from '#/ui/admin/products-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok?: boolean, intent?: string, error?: string, code?: string },
 *   status?: number,
 * }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  let editorData;
  try {
    editorData = await loadAdminProductEditorData(context.params.id);
  } catch (err) {
    // No product with this id.
    if (isRecordNotFound(err)) return renderStatusPage(context, 404);
    throw err;
  }
  const editorContext = await loadAdminProductEditorContext();
  const slotBlocks = await getAdminSlotBlockComponents('product.editor', {
    product: editorData.product,
    mode: 'edit',
  });

  return renderAdminPage(
    context,
    AdminProductEditorPage,
    {
      mode: 'edit',
      ...editorContext,
      ...editorData,
      slotBlocks,
      actionData,
    },
    {
      heading:
        editorData.translationMap[editorContext.locales[0]]?.title ||
        editorData.slugMap[editorContext.locales[0]],
      status,
    }
  );
}

/** What a refused upload answers: the merchant's file, not a fault to log. */
const REFUSED_UPLOADS = Object.fromEntries(
  Object.entries(UPLOAD_ERRORS).map(([code, error]) => [
    code,
    { ok: false, code, error },
  ])
);

/**
 * Each intent: what it does, and the message and log source of a failure.
 * `run` answers a redirect, or nothing to show the editor again.
 *
 * @type {Record<string, {
 *   run: (id: string, formData: FormData) => Promise<Response | void>,
 *   source: string,
 *   userMessage: (err: unknown) => string,
 *   knownCodes?: Record<string, object>,
 * }>}
 */
const INTENTS = {
  'upload-media': {
    run: async (id, formData) => {
      await uploadProductMedia(id, formData.get('file'));
    },
    source: 'admin.products.upload-media',
    knownCodes: REFUSED_UPLOADS,
    // A storage failure's message stays internal (React showed it).
    userMessage: (err) =>
      isDomainError(err)
        ? /** @type {Error} */ (err).message
        : 'Upload failed.',
  },
  'delete-media': {
    run: async (id, formData) => {
      await detachMedia(id, formData.get('mediaId'));
    },
    source: 'admin.products.delete-media',
    userMessage: () => 'Could not remove media.',
  },
  'save': {
    run: async (id, formData) => {
      await persistAdminProduct(id, formData);
    },
    source: 'admin.products.save',
    userMessage: () => 'Could not save product.',
  },
  'delete': {
    run: async (id) => {
      await deleteProduct(id);
      return redirect(routes.admin.products.index.href(), 302);
    },
    source: 'admin.products.delete',
    userMessage: () => 'Could not delete product.',
  },
};

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  const intent = formData.get('intent')?.toString() ?? '';
  const handler = INTENTS[intent];

  if (!handler) {
    return render(context, {
      actionData: { ok: false, error: 'Unknown intent.' },
      status: 400,
    });
  }

  try {
    const response = await handler.run(id, formData);
    if (response) return response;
  } catch (err) {
    const actionData = handleAdminActionError(err, {
      source: handler.source,
      intent,
      userMessage: handler.userMessage(err),
      knownCodes: handler.knownCodes,
    });
    return render(context, {
      // The page translates the codes it knows.
      actionData: { ...actionData, code: err?.code },
      status: 400,
    });
  }
  return render(context, { actionData: { ok: true, intent } });
}

export default createController(routes.admin.products.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
