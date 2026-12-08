// GET /api/admin/v1/subscriptions — list customer subscriptions
// POST /api/admin/v1/subscriptions — create customer subscription
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  createSubscription,
  listSubscriptions,
  parseCreateSubscriptionInput,
  parseSubscriptionListParams,
  SUBSCRIPTION_STATUSES,
} from '#/core/subscriptions/index.server.js';

import { routes } from '#/routes.js';

const mapSubscriptionError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: [
    'CUSTOMER_ID_REQUIRED',
    'PLAN_ID_REQUIRED',
    'INVALID_SUBSCRIPTION_STATUS',
  ],
});

async function index({ request }) {
  const url = new URL(request.url);

  try {
    const params = parseSubscriptionListParams(url.searchParams);
    const result = await listSubscriptions(params);
    return Response.json({
      ...result,
      subscriptionStatuses: SUBSCRIPTION_STATUSES,
    });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

async function create({ request }) {
  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    parseCreateSubscriptionInput(body);
    const subscription = await createSubscription(body);
    return Response.json({ subscription }, { status: 201 });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

export default createController(routes.api.admin.v1.subscriptions, {
  actions: {
    index,
    create,
  },
});
