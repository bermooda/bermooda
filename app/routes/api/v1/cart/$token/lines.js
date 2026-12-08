// POST /api/v1/cart/:token/lines — add a line to the cart

import { createController } from 'remix/router';

import {
  cartNotFoundResponse,
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
import { addLine, getCart } from '#/core/cart/index.server.js';

import { routes } from '#/routes.js';

async function create({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  const { variantId, quantity = 1, locale, currency } = parsed.body;
  if (!variantId) {
    return Response.json({ error: 'variantId is required' }, { status: 400 });
  }

  const cart = await getCart(params.token);
  if (!cart) return cartNotFoundResponse();

  try {
    await addLine(cart.id, variantId, quantity, { locale, currency });
    const updated = await getCart(params.token);
    return Response.json({ cart: updated }, { status: 201 });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.v1.cart.$token.lines, {
  actions: {
    create,
  },
});
