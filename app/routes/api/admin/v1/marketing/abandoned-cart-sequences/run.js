// POST /api/admin/v1/marketing/abandoned-cart-sequences/run
// Queue abandoned-cart sequence processing. Requires admin-scoped API key.

import { createController } from 'remix/router';

import { queueAbandonedCartSequence } from '#/core/marketing/job.server.js';

import { routes } from '#/routes.js';

/**
 * @param {{ request: Request }} args
 * @returns {Promise<Response>}
 */
async function action() {
  queueAbandonedCartSequence();
  return Response.json({ queued: true }, { status: 202 });
}

export default createController(
  routes.api.admin.v1.marketing.abandonedCartSequences.run,
  {
    actions: {
      action,
    },
  }
);
