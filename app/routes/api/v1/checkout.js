// POST /api/v1/checkout — create a checkout session from a cart

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
import { createCheckoutSessionFromCartToken } from '#/core/checkout/index.server.js';
import { authorizeApiCustomer } from '#/core/storefront/api-customer.server.js';

import { routes } from '#/routes.js';

async function create({ request }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  const { cartToken, customerId, email } = parsed.body;
  if (!cartToken) {
    return Response.json({ error: 'cartToken is required' }, { status: 400 });
  }

  try {
    const session = await createCheckoutSessionFromCartToken(cartToken, {
      customerId: await authorizeApiCustomer(request, customerId),
      email,
    });
    return Response.json({ session }, { status: 201 });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.v1.checkout, {
  actions: {
    create,
  },
});
