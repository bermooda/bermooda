// GET /api/admin/v1/media/:id — get a media record
// Requires admin-scoped API key (or media:read).

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { requireAdminApiScope } from '#/core/api-keys/middleware.server.js';
import { getMedia } from '#/core/storage/index.server.js';

import { routes } from '#/routes.js';

const mapMediaError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const media = await getMedia(params.id);
    return Response.json({ media });
  } catch (err) {
    return mapMediaError(err);
  }
}

export default createController(routes.api.admin.v1.media.$id, {
  actions: {
    show: {
      middleware: [requireAdminApiScope('media:read')],
      handler: show,
    },
  },
});
