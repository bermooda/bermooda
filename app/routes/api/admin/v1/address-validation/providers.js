// GET /api/admin/v1/address-validation/providers

import { createController } from 'remix/router';

import { listProvidersWithDetails } from '#/core/address-validation/index.server.js';

import { routes } from '#/routes.js';

async function index() {
  return Response.json({ providers: listProvidersWithDetails() });
}

export default createController(
  routes.api.admin.v1.addressValidation.providers,
  {
    actions: {
      index,
    },
  }
);
