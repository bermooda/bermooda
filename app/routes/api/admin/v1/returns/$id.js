// GET /api/admin/v1/returns/:id — get a single return
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getReturn } from '#/core/returns/index.server.js';

import { routes } from '#/routes.js';

const mapReturnError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const returnRecord = await getReturn(params.id);
    return Response.json({ return: returnRecord });
  } catch (err) {
    return mapReturnError(err);
  }
}

export default createController(routes.api.admin.v1.returns.$id, {
  actions: {
    show,
  },
});
