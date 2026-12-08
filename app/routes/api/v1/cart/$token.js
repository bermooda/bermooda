// GET/DELETE /api/v1/cart/:token

import { createController } from 'remix/router';

import { cartNotFoundResponse } from '#/libs/api/public/index.server.js';
import { deleteCart, getCart } from '#/core/cart/index.server.js';

import { routes } from '#/routes.js';

async function show({ params }) {
  const cart = await getCart(params.token);
  if (!cart) return cartNotFoundResponse();
  return Response.json({ cart });
}

async function destroy({ params }) {
  const deleted = await deleteCart(params.token);
  if (!deleted) return cartNotFoundResponse();

  return Response.json({ deleted: true });
}

export default createController(routes.api.v1.cart.$token, {
  actions: {
    show,
    destroy,
  },
});
