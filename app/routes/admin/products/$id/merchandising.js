// /admin/products/:id/merchandising: a product's attributes and related
// products.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import {
  createProductAttribute,
  deleteProductAttribute,
  listProductAttributes,
} from '#/core/catalog/attributes.server.js';
import { getProduct } from '#/core/catalog/index.server.js';
import {
  listProductRelations,
  setProductRelations,
} from '#/core/catalog/relations.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminProductMerchandisingPage } from '#/ui/admin/products-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {number} [status]
 */
async function render(context, status) {
  const { id } = context.params;
  const product = await getProduct(id, { locale: 'en' });
  if (!product) return renderStatusPage(context, 404);

  const [attributes, related] = await Promise.all([
    listProductAttributes(id),
    listProductRelations(id, 'related'),
  ]);

  return renderAdminPage(
    context,
    AdminProductMerchandisingPage,
    { product, attributes, related },
    {
      title: `Merchandising — ${product.title ?? 'Product'}`,
      status,
    }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  const intent = formData.get('intent');

  if (intent === 'addAttribute') {
    const name = formData.get('name')?.toString().trim();
    const valuesRaw = formData.get('values')?.toString().trim();
    // React showed no message for a missing name either.
    if (!name) return render(context, 400);
    const values = valuesRaw ? valuesRaw.split(',').map((v) => v.trim()) : [];
    await createProductAttribute(id, { name, values });
  } else if (intent === 'deleteAttribute') {
    await deleteProductAttribute(formData.get('attributeId'));
  } else if (intent === 'setRelated') {
    const idsRaw = formData.get('relatedIds')?.toString().trim();
    const relatedIds = idsRaw
      ? idsRaw
          .split(',')
          .map((relatedId) => relatedId.trim())
          .filter(Boolean)
      : [];
    await setProductRelations(id, 'related', relatedIds);
  }

  return redirect(
    routes.admin.products.$id.merchandising.index.href({ id }),
    302
  );
}

export default createController(routes.admin.products.$id.merchandising, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
