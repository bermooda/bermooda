// /admin/subscriptions/new: create a subscription plan.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import { listRecentVariantsForInventory } from '#/core/inventory/index.server.js';
import {
  createSubscriptionPlan,
  parseCreatePlanFromForm,
} from '#/core/subscriptions/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminSubscriptionPlanPage } from '#/ui/admin/subscriptions-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const variants = await listRecentVariantsForInventory({ take: 50 });
  return renderAdminPage(
    context,
    AdminSubscriptionPlanPage,
    { mode: 'create', variants, actionData },
    { title: 'New plan — Subscriptions', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const plan = await createSubscriptionPlan(
      parseCreatePlanFromForm(formData)
    );
    return redirect(
      routes.admin.subscriptions.$id.show.href({ id: plan.id }),
      302
    );
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not create plan.',
      source: 'admin/subscriptions/new',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
}

export default createController(routes.admin.subscriptions.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
