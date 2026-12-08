// /admin/customer-groups/:id: a customer group's members; add and remove.

import { createController } from 'remix/router';

import {
  addCustomerToGroup,
  getCustomerGroup,
  removeCustomerFromGroup,
} from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { AdminCustomerGroupPage } from '#/ui/admin/customer-groups-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, intent?: string, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const group = await getCustomerGroup(context.params.id);
  if (!group) return renderStatusPage(context, 404);

  return renderAdminPage(
    context,
    AdminCustomerGroupPage,
    { group, actionData },
    { title: `${group.name} — Customer groups`, status }
  );
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 */
async function runIntent(context, formData) {
  const intent = formData.get('intent')?.toString();
  const customerId = formData.get('customerId')?.toString();
  if (!customerId) return { error: 'Customer is required.' };

  try {
    if (intent === 'add-member') {
      await addCustomerToGroup(context.params.id, customerId);
      return { ok: true, intent };
    }
    if (intent === 'remove-member') {
      await removeCustomerFromGroup(context.params.id, customerId);
      return { ok: true, intent };
    }
    return { error: 'Unknown action.' };
  } catch (err) {
    return { error: err.message ?? 'Could not update members.' };
  }
}

export default createController(routes.admin.customerGroups.$id, {
  actions: {
    show: (context) => render(context),
    async action(context) {
      const result = await runIntent(context, await context.request.formData());
      return render(context, {
        actionData: result,
        status: result.error ? 400 : 200,
      });
    },
  },
});
