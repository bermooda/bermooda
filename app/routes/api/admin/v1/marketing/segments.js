// GET /api/admin/v1/marketing/segments — list segments
// POST /api/admin/v1/marketing/segments — create segment
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  jsonListResponse,
  parseAdminListPagination,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import { createSegment, listSegments } from '#/core/marketing/index.server';

import { routes } from '#/routes';

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams, {
    limit: 50,
  });

  const { segments, total } = await listSegments({ page, limit });
  return jsonListResponse('segments', { items: segments, total, page, limit });
}

async function create({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const segment = await createSegment(parsed.body);
    return Response.json({ segment }, { status: 201 });
  } catch (err) {
    if (err.code === 'NAME_REQUIRED') {
      return jsonDomainError(err);
    }
    throw err;
  }
}

export default createController(routes.api.admin.v1.marketing.segments, {
  actions: {
    index,
    create,
  },
});
