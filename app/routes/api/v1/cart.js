// POST /api/v1/cart — create a cart (public)

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
import { createCart } from '#/core/cart/index.server.js';
import { resolveChannelFromRequest } from '#/core/channels/index.server.js';
import { authorizeApiCustomer } from '#/core/storefront/api-customer.server.js';

import { routes } from '#/routes.js';

async function create({ request }) {
  const parsed = await parseJsonBody(request, { defaultValue: {} });
  if (parsed.error) return parsed.error;

  let customerId;
  try {
    customerId = await authorizeApiCustomer(request, parsed.body.customerId);
  } catch (err) {
    return jsonDomainError(err);
  }

  const channel = await resolveChannelFromRequest(request);
  const cart = await createCart({
    currency: parsed.body.currency ?? 'USD',
    customerId,
    salesChannelId: channel?.id,
  });

  return Response.json({ cart }, { status: 201 });
}

export default createController(routes.api.v1.cart, {
  actions: {
    create,
  },
});
