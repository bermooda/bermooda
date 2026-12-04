// POST /api/v1/cart — create a cart (public)

import { createController } from 'remix/router';

import { parseJsonBody, requireMethod } from '#/libs/api/public/index.server';
import { createCart } from '#/core/cart/index.server';
import { resolveChannelFromRequest } from '#/core/channels/index.server';

import { routes } from '#/routes';

async function create({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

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
