// /admin/products/new: the product editor for a new product, created on
// save.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server.js';
import {
  createBlankProduct,
  loadAdminProductEditorContext,
  NEW_VARIANT_ID,
  persistAdminProduct,
  validatePrimarySlug,
} from '#/core/catalog/admin-product-form.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminProductEditorPage } from '#/ui/admin/products-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const editorContext = await loadAdminProductEditorContext();
  const product = {
    id: null,
    publishedAt: null,
    createdAt: new Date().toISOString(),
    variants: [
      {
        id: NEW_VARIANT_ID,
        sku: '',
        inventoryCount: 0,
        inventoryTracked: true,
        position: 0,
        prices: {},
      },
    ],
    options: [],
    selectedCategoryIds: [],
    media: [],
  };
  const slotBlocks = await getAdminSlotBlockComponents('product.editor', {
    product,
    mode: 'create',
  });

  return renderAdminPage(
    context,
    AdminProductEditorPage,
    {
      mode: 'create',
      ...editorContext,
      product,
      translationMap: {},
      slugMap: {},
      slotBlocks,
      actionData,
    },
    { heading: (t) => t('admin.products.index.newButton'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();

  if (formData.get('intent') !== 'create') {
    return render(context, {
      actionData: { error: 'Invalid request.' },
      status: 400,
    });
  }

  try {
    const editorContext = await loadAdminProductEditorContext();
    const primaryLocale = editorContext.locales[0] ?? 'en';
    const slugError = await validatePrimarySlug(formData, primaryLocale);
    if (slugError.error) {
      return render(context, { actionData: slugError, status: 400 });
    }

    const { id, defaultVariantId } = await createBlankProduct();

    await persistAdminProduct(id, formData, {
      variantIdMap: { [NEW_VARIANT_ID]: defaultVariantId },
    });

    return redirect(routes.admin.products.$id.show.href({ id }), 302);
  } catch (err) {
    const actionData = handleAdminActionError(err, {
      source: 'admin.products.create',
      shape: 'error',
      userMessage: 'Could not create product.',
    });
    return render(context, { actionData, status: 400 });
  }
}

export default createController(routes.admin.products.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
