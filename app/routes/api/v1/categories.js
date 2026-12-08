// GET /api/v1/categories — list categories (public)

import { createController } from 'remix/router';

import { listCategories } from '#/core/catalog/index.server.js';
import { parsePublicCategoryListParams } from '#/core/catalog/params/index.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const { locale } = parsePublicCategoryListParams(url);

  const categories = await listCategories({ locale });
  return Response.json({ categories });
}

export default createController(routes.api.v1.categories, {
  actions: {
    index,
  },
});
