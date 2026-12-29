// /admin/price-lists/new: create a price list (name, currency, customer
// group, priority).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  createPriceList,
  listCustomerGroups,
} from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminNewPriceListPage } from '#/ui/admin/price-lists-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const groups = await listCustomerGroups();
  return renderAdminPage(
    context,
    AdminNewPriceListPage,
    { groups, actionData },
    { heading: (t) => t('admin.priceLists.new.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const name = formData.get('name')?.toString().trim();
  const currency = formData.get('currency')?.toString().trim().toUpperCase();
  const customerGroupId = formData.get('customerGroupId')?.toString() || null;
  const priority = parseInt(formData.get('priority')?.toString() ?? '0', 10);
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (!name || !currency) return fail('Name and currency are required.');

  try {
    await createPriceList({
      name,
      currency,
      customerGroupId: customerGroupId || null,
      priority,
      active: true,
    });
  } catch (err) {
    const handled = handleError(err, {
      message: 'Admin price list create failed',
      source: 'admin/price-lists/new',
    });
    return fail(handled.data.error);
  }
  return redirect(routes.admin.priceLists.index.href(), 302);
}

export default createController(routes.admin.priceLists.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
