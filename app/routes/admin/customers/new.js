// /admin/customers/new: create a customer (email, name, phone).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import { createCustomer } from '#/core/customers/index.server.js';

import { routes } from '#/routes.js';
import { AdminNewCustomerPage } from '#/ui/admin/customers-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminNewCustomerPage,
    { actionData },
    { title: 'New customer', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const email = formData.get('email')?.toString().trim() ?? '';
  const name = formData.get('name')?.toString().trim() || null;
  const phone = formData.get('phone')?.toString().trim() || null;
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (!email) return fail('Email is required.');

  try {
    const customer = await createCustomer({ email, name, phone });
    return redirect(
      routes.admin.customers.$id.show.href({ id: customer.id }),
      302
    );
  } catch (err) {
    if (err.code === 'CUSTOMER_EMAIL_EXISTS' || err.code === 'EMAIL_INVALID') {
      return fail(err.message);
    }
    const handled = handleError(err, {
      message: 'Admin customer create failed',
      source: 'admin/customers/new',
    });
    return fail(handled.data.error);
  }
}

export default createController(routes.admin.customers.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
