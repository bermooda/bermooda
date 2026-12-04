// GET/DELETE /api/v1/cart/:token

import { createController } from 'remix/router';

import {
  cartNotFoundResponse,
  requireMethod,
} from '#/libs/api/public/index.server';
import { deleteCart, getCart } from '#/core/cart/index.server';

import { routes } from '#/routes';

async function show({ params }) {
  const cart = await getCart(params.token);
  if (!cart) return cartNotFoundResponse();
  return Response.json({ cart });
}

async function destroy({ request, params }) {
  const methodError = requireMethod(request, 'DELETE');
  if (methodError) return methodError;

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
