// GET /api/admin/v1/marketing/abandoned-cart-sequences/:id — get sequence step
// PATCH /api/admin/v1/marketing/abandoned-cart-sequences/:id — update sequence step
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  getAbandonedCartSequence,
  updateAbandonedCartSequence,
} from '#/core/marketing/index.server';

import { routes } from '#/routes';

const mapSequenceError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function sequenceNotFoundResponse() {
  return Response.json(
    { error: 'Abandoned cart sequence not found' },
    { status: 404 }
  );
}

async function show({ params }) {
  try {
    const sequence = await getAbandonedCartSequence(params.id);
    return Response.json({ sequence });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return sequenceNotFoundResponse();
    }
    throw err;
  }
}

async function update({ request, params }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const sequence = await updateAbandonedCartSequence(params.id, parsed.body);
    return Response.json({ sequence });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return sequenceNotFoundResponse();
    }
    return mapSequenceError(err);
  }
}

export default createController(
  routes.api.admin.v1.marketing.abandonedCartSequences.$id,
  {
    actions: {
      show,
      update,
    },
  }
);
