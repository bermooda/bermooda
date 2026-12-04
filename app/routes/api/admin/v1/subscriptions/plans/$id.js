// GET /api/admin/v1/subscriptions/plans/:id — get subscription plan
// PATCH /api/admin/v1/subscriptions/plans/:id — update subscription plan
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  getSubscriptionPlan,
  parseUpdatePlanInput,
  updateSubscriptionPlan,
} from '#/core/subscriptions/index.server';

import { routes } from '#/routes';

const mapPlanError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: [
    'PLAN_NAME_REQUIRED',
    'INVALID_SUBSCRIPTION_INTERVAL',
    'INVALID_INTERVAL_COUNT',
    'PLAN_UPDATE_EMPTY',
  ],
});

async function show({ params }) {
  try {
    const plan = await getSubscriptionPlan(params.id);
    return Response.json({ plan });
  } catch (err) {
    return mapPlanError(err);
  }
}

async function update({ request, params }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    parseUpdatePlanInput(body);
    const plan = await updateSubscriptionPlan(params.id, body);
    return Response.json({ plan });
  } catch (err) {
    return mapPlanError(err);
  }
}

export default createController(routes.api.admin.v1.subscriptions.plans.$id, {
  actions: {
    show,
    update,
  },
});
