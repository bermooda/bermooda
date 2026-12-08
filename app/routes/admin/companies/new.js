// /admin/companies/new: create a B2B company (name, tax id, net terms).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import {
  createCompany,
  parseCreateCompanyForm,
} from '#/core/b2b/index.server.js';

import { routes } from '#/routes.js';
import { AdminNewCompanyPage } from '#/ui/admin/companies-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminNewCompanyPage,
    { actionData },
    { title: 'New company — Companies', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const company = await createCompany(parseCreateCompanyForm(formData));
    return redirect(
      routes.admin.companies.$id.show.href({ id: company.id }),
      302
    );
  } catch (err) {
    return render(context, {
      actionData: { error: err.message ?? 'Could not create company.' },
      status: 400,
    });
  }
}

export default createController(routes.admin.companies.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
