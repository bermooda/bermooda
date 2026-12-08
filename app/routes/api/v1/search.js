// GET /api/v1/search — storefront search (public)

import { createController } from 'remix/router';

import { search } from '#/core/search/index.server.js';
import { parsePublicSearchParams } from '#/core/search/params/index.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parsePublicSearchParams(url);
  const { query, page, limit, locale, currency, sort, filters } = params;

  const result = await search({
    query,
    filters,
    sort,
    page,
    limit,
    locale,
    currency,
  });

  return Response.json({ ...result, page, limit, query });
}

export default createController(routes.api.v1.search, {
  actions: {
    index,
  },
});
