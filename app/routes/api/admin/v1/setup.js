// GET /api/admin/v1/setup — bootstrap status (no API key required)
// Rate-limited; safe to expose (no secrets).

import { createController } from 'remix/router';

import { rateLimitMiddleware } from '#/libs/rate-limit.server';
import { getSetupStatus } from '#/core/setup/index.server';

import { routes } from '#/routes';

async function index() {
  const setup = await getSetupStatus();
  return Response.json({ setup });
}

export default createController(routes.api.admin.v1.setup, {
  middleware: [rateLimitMiddleware('setup')],
  actions: {
    index,
  },
});
