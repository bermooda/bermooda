// GET /api/v1/checkout/:id — get a checkout session

import { createController } from 'remix/router';

import { getCheckoutSession } from '#/core/checkout/index.server.js';

import { routes } from '#/routes.js';

async function show({ params }) {
  const session = await getCheckoutSession(params.id);
  if (!session) {
    return Response.json(
      { error: 'Checkout session not found' },
      { status: 404 }
    );
  }
  return Response.json({ session });
}

export default createController(routes.api.v1.checkout.$id, {
  actions: {
    show,
  },
});
