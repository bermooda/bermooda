// GET /api/admin/v1/back-in-stock-subscriptions/:id — get subscription
// DELETE /api/admin/v1/back-in-stock-subscriptions/:id — delete subscription
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import {
  deleteBackInStockSubscription,
  getBackInStockSubscription,
} from '#/core/back-in-stock/index.server.js';

import { routes } from '#/routes.js';

const mapSubscriptionError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const subscription = await getBackInStockSubscription(params.id);
    return Response.json({ subscription });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

async function destroy({ params }) {
  try {
    await deleteBackInStockSubscription(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    return mapSubscriptionError(err);
  }
}

export default createController(
  routes.api.admin.v1.backInStockSubscriptions.$id,
  {
    actions: {
      show,
      destroy,
    },
  }
);
