// GET /api/admin/v1/storage — storage configuration status
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { loadStorageStatus } from '#/core/storage/index.server.js';

import { routes } from '#/routes.js';

async function index() {
  return Response.json(loadStorageStatus());
}

export default createController(routes.api.admin.v1.storage, {
  actions: {
    index,
  },
});
