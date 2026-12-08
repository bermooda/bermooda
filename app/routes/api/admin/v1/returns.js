// GET /api/admin/v1/returns — list returns
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import {
  listReturns,
  parseReturnListParams,
  RETURN_RESOLUTIONS,
  RETURN_STATUSES,
} from '#/core/returns/index.server.js';

import { routes } from '#/routes.js';

const mapReturnListError = createDomainErrorMapper({
  badRequest: ['INVALID_RETURN_STATUS'],
});

async function index({ request }) {
  const url = new URL(request.url);

  try {
    const params = parseReturnListParams(url.searchParams);
    const result = await listReturns(params);
    return Response.json({
      ...result,
      returnStatuses: RETURN_STATUSES,
      returnResolutions: RETURN_RESOLUTIONS,
    });
  } catch (err) {
    return mapReturnListError(err);
  }
}

export default createController(routes.api.admin.v1.returns, {
  actions: {
    index,
  },
});
