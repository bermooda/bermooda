// GET /api/admin/v1/pos/sessions/:id — get a single POS session
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getPosSession } from '#/core/pos/index.server.js';

import { routes } from '#/routes.js';

const mapPosError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const session = await getPosSession(params.id);
    return Response.json({ session });
  } catch (err) {
    return mapPosError(err);
  }
}

export default createController(routes.api.admin.v1.pos.sessions.$id, {
  actions: {
    show,
  },
});
