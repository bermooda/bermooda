// GET /api/admin/v1/webhook-subscriptions/:id — get subscription + recent deliveries
// PATCH /api/admin/v1/webhook-subscriptions/:id — update subscription
// DELETE /api/admin/v1/webhook-subscriptions/:id — delete subscription
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  getSubscription,
  deleteSubscription,
  listDeliveries,
  updateSubscription,
} from '#/core/webhooks/index.server.js';

import { routes } from '#/routes.js';

const mapWebhookSubscriptionError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function subscriptionNotFoundResponse() {
  return Response.json({ error: 'Subscription not found' }, { status: 404 });
}

async function show({ params }) {
  try {
    const [subscription, deliveries] = await Promise.all([
      getSubscription(params.id),
      listDeliveries(params.id),
    ]);
    return Response.json({ subscription, deliveries });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return subscriptionNotFoundResponse();
    }
    throw err;
  }
}

async function destroy({ params }) {
  try {
    await deleteSubscription(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return subscriptionNotFoundResponse();
    }
    return jsonDomainError(err);
  }
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const subscription = await updateSubscription(params.id, parsed.body);
    return Response.json({ subscription });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return subscriptionNotFoundResponse();
    }
    return mapWebhookSubscriptionError(err);
  }
}

export default createController(routes.api.admin.v1.webhookSubscriptions.$id, {
  actions: {
    show,
    update,
    destroy,
  },
});
