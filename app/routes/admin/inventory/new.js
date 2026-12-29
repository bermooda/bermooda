// /admin/inventory/new: create a stock location (name, code, pickup).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import { createLocation } from '#/core/inventory/index.server.js';

import { routes } from '#/routes.js';
import { AdminNewInventoryLocationPage } from '#/ui/admin/inventory-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminNewInventoryLocationPage,
    { actionData },
    { heading: (t) => t('admin.inventory.new.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const name = formData.get('name')?.toString().trim();
  const code = formData.get('code')?.toString().trim().toLowerCase();

  if (!name || !code) {
    return render(context, {
      actionData: { error: 'Name and code are required.' },
      status: 400,
    });
  }

  const allowsPickup =
    formData.get('allowsPickup') === 'on' ||
    formData.get('allowsPickup') === 'true';

  try {
    await createLocation({ name, code, allowsPickup });
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not create location.',
      source: 'admin/inventory/new',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.inventory.index.href(), 302);
}

export default createController(routes.admin.inventory.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
