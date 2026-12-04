// GET /api/admin/v1/subscriptions/:id — get customer subscription
// PATCH /api/admin/v1/subscriptions/:id — cancel subscription
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  cancelSubscription,
  getSubscription,
} from '#/core/subscriptions/index.server';

import { routes } from '#/routes';

const mapSubscriptionError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const subscription = await getSubscription(params.id);
    return Response.json({ subscription });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

async function update({ request, params }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  try {
    const subscription = await cancelSubscription(params.id);
    return Response.json({ subscription });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

export default createController(routes.api.admin.v1.subscriptions.$id, {
  actions: {
    show,
    update,
  },
});
