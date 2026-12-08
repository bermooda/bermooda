// /admin/subscriptions/:id: edit a subscription plan (name, interval,
// active).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  getSubscriptionPlan,
  parseUpdatePlanInput,
  updateSubscriptionPlan,
} from '#/core/subscriptions/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminSubscriptionPlanPage } from '#/ui/admin/subscriptions-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  let plan;
  try {
    plan = await getSubscriptionPlan(context.params.id);
  } catch (err) {
    if (err.code === 'NOT_FOUND' || err.status === 404) {
      return renderStatusPage(context, 404);
    }
    throw err;
  }
  return renderAdminPage(
    context,
    AdminSubscriptionPlanPage,
    { mode: 'edit', plan, actionData },
    { title: `${plan.name ?? 'Edit plan'} — Subscriptions`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const input = parseUpdatePlanInput({
      name: formData.get('name'),
      interval: formData.get('interval'),
      intervalCount: formData.get('intervalCount'),
      active: formData.get('active') === 'on',
    });
    await updateSubscriptionPlan(context.params.id, input);
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not save plan.',
      source: 'admin/subscriptions/:id',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.subscriptions.index.href(), 302);
}

export default createController(routes.admin.subscriptions.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
