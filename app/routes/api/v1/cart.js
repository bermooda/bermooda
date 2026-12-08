// POST /api/v1/cart — create a cart (public)

import { createController } from 'remix/router';

import { parseJsonBody } from '#/libs/api/public/index.server.js';
import { createCart } from '#/core/cart/index.server.js';
import { resolveChannelFromRequest } from '#/core/channels/index.server.js';

import { routes } from '#/routes.js';

async function create({ request }) {
  const parsed = await parseJsonBody(request, { defaultValue: {} });
  if (parsed.error) return parsed.error;

  const channel = await resolveChannelFromRequest(request);
  const cart = await createCart({
    currency: parsed.body.currency ?? 'USD',
    customerId: parsed.body.customerId ?? undefined,
    salesChannelId: channel?.id,
  });

  return Response.json({ cart }, { status: 201 });
}

export default createController(routes.api.v1.cart, {
  actions: {
    create,
  },
});
