// PATCH/DELETE /api/v1/cart/:token/lines/:lineId

import { createController } from 'remix/router';

import {
  cartNotFoundResponse,
  jsonDomainError,
  methodNotAllowedResponse,
  parseJsonBody,
} from '#/libs/api/public/index.server';
import { getCart, removeLine, updateQuantity } from '#/core/cart/index.server';

import { routes } from '#/routes';

/**
 * Runs a line change; an unknown line answers 404.
 *
 * @param {() => Promise<void>} change
 * @returns {Promise<Response | null>}
 */
async function changeLine(change) {
  try {
    await change();
    return null;
  } catch (err) {
    if (err?.code === 'LINE_NOT_FOUND') return jsonDomainError(err);
    throw err;
  }
}

async function action({ request, params }) {
  const cart = await getCart(params.token);
  if (!cart) return cartNotFoundResponse();

  if (request.method === 'DELETE') {
    const error = await changeLine(() => removeLine(cart.id, params.lineId));
    if (error) return error;
    const updated = await getCart(params.token);
    return Response.json({ cart: updated });
  }

  if (request.method === 'PATCH') {
    const parsed = await parseJsonBody(request);
    if (parsed.error) return parsed.error;

    const { quantity } = parsed.body;
    if (typeof quantity !== 'number') {
      return Response.json(
        { error: 'quantity must be a number' },
        { status: 400 }
      );
    }

    const error = await changeLine(() =>
      updateQuantity(cart.id, params.lineId, quantity)
    );
    if (error) return error;
    const updated = await getCart(params.token);
    return Response.json({ cart: updated });
  }

  return methodNotAllowedResponse();
}

export default createController(routes.api.v1.cart.$token.lines.$lineId, {
  actions: {
    update: action,
    destroy: action,
  },
});
