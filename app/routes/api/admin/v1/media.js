// POST /api/admin/v1/media — upload a file and create a Media record
// multipart/form-data with field `file` (JPEG, PNG, WebP, GIF or AVIF)
// Requires admin-scoped API key (or media:write).

import { createController } from 'remix/router';

import logger from '#/utils/logger.server.js';
import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { requireAdminApiScope } from '#/core/api-keys/middleware.server.js';
import { uploadAndCreateMedia } from '#/core/storage/index.server.js';

import { routes } from '#/routes.js';

const mapMediaError = createDomainErrorMapper({
  badRequest: ['FILE_REQUIRED', 'INVALID_FILE', 'STORAGE_NOT_CONFIGURED'],
});

async function create({ request }) {
  let formData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: 'Expected multipart/form-data', code: 'INVALID_BODY' },
      { status: 400 }
    );
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return Response.json(
      { error: 'file field is required', code: 'INVALID_FILE' },
      { status: 400 }
    );
  }

  try {
    const media = await uploadAndCreateMedia(file);
    return Response.json({ media }, { status: 201 });
  } catch (err) {
    if (err?.code === 'STORAGE_FAILED') {
      logger.error({ err }, 'media upload: storage failed');
    }
    return mapMediaError(err);
  }
}

export default createController(routes.api.admin.v1.media, {
  actions: {
    create: {
      middleware: [requireAdminApiScope('media:write')],
      handler: create,
    },
  },
});
