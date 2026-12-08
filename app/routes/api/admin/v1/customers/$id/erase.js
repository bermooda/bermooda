// POST /api/admin/v1/customers/:id/erase — anonymize customer PII
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { eraseCustomer } from '#/core/gdpr/index.server.js';

import { routes } from '#/routes.js';

const mapEraseError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  conflict: ['ALREADY_ERASED'],
});

async function action({ params }) {
  try {
    const result = await eraseCustomer(params.id);
    return Response.json(result);
  } catch (err) {
    return mapEraseError(err);
  }
}

export default createController(routes.api.admin.v1.customers.$id.erase, {
  actions: {
    action,
  },
});
