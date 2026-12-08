// GET /api/admin/v1/back-in-stock-subscriptions — list subscriptions
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import {
  listBackInStockSubscriptions,
  parseSubscriptionListParams,
  SUBSCRIPTION_STATUSES,
} from '#/core/back-in-stock/index.server.js';

import { routes } from '#/routes.js';

const mapSubscriptionError = createDomainErrorMapper({
  badRequest: ['INVALID_SUBSCRIPTION_STATUS'],
});

async function index({ request }) {
  const url = new URL(request.url);

  try {
    const params = parseSubscriptionListParams(url.searchParams);
    const result = await listBackInStockSubscriptions(params);
    return Response.json({
      ...result,
      subscriptionStatuses: SUBSCRIPTION_STATUSES,
    });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

export default createController(routes.api.admin.v1.backInStockSubscriptions, {
  actions: {
    index,
  },
});
