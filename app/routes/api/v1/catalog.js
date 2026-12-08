// GET /api/v1/catalog — list products (public, no API key required)

import { createController } from 'remix/router';

import { listProducts } from '#/core/catalog/index.server.js';
import { parsePublicCatalogListParams } from '#/core/catalog/params/index.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit, locale, currency, categoryId } =
    parsePublicCatalogListParams(url);

  const { products, total } = await listProducts({
    page,
    limit,
    locale,
    currency,
    categoryId,
    published: true,
  });

  return Response.json({ products, total, page, limit });
}

export default createController(routes.api.v1.catalog, {
  actions: {
    index,
  },
});
