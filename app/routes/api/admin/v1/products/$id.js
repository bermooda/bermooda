// GET /api/admin/v1/products/:id — get product
// PATCH /api/admin/v1/products/:id — update product
// DELETE /api/admin/v1/products/:id — delete product
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  jsonResourceOr404,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  getProduct,
  updateProduct,
  deleteProduct,
} from '#/core/catalog/index.server.js';

import { routes } from '#/routes.js';

async function show({ request, params }) {
  const url = new URL(request.url);
  const locale = url.searchParams.get('locale') ?? 'en';
  const currency = url.searchParams.get('currency') ?? 'USD';

  const product = await getProduct(params.id, { locale, currency });
  return jsonResourceOr404('product', product, {
    message: 'Product not found',
  });
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const product = await updateProduct(params.id, parsed.body);
    return Response.json({ product });
  } catch (err) {
    return jsonDomainError(err);
  }
}

async function destroy({ params }) {
  try {
    await deleteProduct(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.admin.v1.products.$id, {
  actions: {
    show,
    update,
    destroy,
  },
});
