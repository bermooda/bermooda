// GET /api/admin/v1/marketing/abandoned-cart-sequences — list sequence steps
// POST /api/admin/v1/marketing/abandoned-cart-sequences — create sequence step
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  jsonListResponse,
  parseAdminListPagination,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  createAbandonedCartSequence,
  listAbandonedCartSequences,
} from '#/core/marketing/index.server';

import { routes } from '#/routes';

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams, {
    limit: 50,
  });

  const { sequences, total } = await listAbandonedCartSequences({
    page,
    limit,
  });
  return jsonListResponse('sequences', {
    items: sequences,
    total,
    page,
    limit,
  });
}

async function create({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const sequence = await createAbandonedCartSequence(parsed.body);
    return Response.json({ sequence }, { status: 201 });
  } catch (err) {
    if (err.code === 'SEQUENCE_INVALID') {
      return jsonDomainError(err);
    }
    throw err;
  }
}

export default createController(
  routes.api.admin.v1.marketing.abandonedCartSequences,
  {
    actions: {
      index,
      create,
    },
  }
);
