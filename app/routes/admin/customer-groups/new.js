// /admin/customer-groups/new: create a customer group (name, handle).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import { createCustomerGroup } from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { AdminNewCustomerGroupPage } from '#/ui/admin/customer-groups-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminNewCustomerGroupPage,
    { actionData },
    { title: 'New customer group', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const name = formData.get('name')?.toString().trim();
  const handle = formData.get('handle')?.toString().trim().toLowerCase();
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (!name || !handle) return fail('Name and handle are required.');

  try {
    await createCustomerGroup({ name, handle });
  } catch (err) {
    const handled = handleError(err, {
      message: 'Admin customer group create failed',
      source: 'admin/customer-groups/new',
    });
    return fail(handled.data.error);
  }
  return redirect(routes.admin.customerGroups.index.href(), 302);
}

export default createController(routes.admin.customerGroups.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
