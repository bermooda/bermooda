// GET /api/admin/v1/customers/:id/data-export — portable JSON export
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { exportCustomerData } from '#/core/gdpr/index.server.js';

import { routes } from '#/routes.js';

const mapDataExportError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function index({ params }) {
  try {
    const data = await exportCustomerData(params.id);
    return Response.json(data);
  } catch (err) {
    return mapDataExportError(err);
  }
}

export default createController(routes.api.admin.v1.customers.$id.dataExport, {
  actions: {
    index,
  },
});
