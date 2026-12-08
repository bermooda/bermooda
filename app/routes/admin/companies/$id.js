// /admin/companies/:id: a B2B company's details and members; add a member.

import { createController } from 'remix/router';

import {
  addCompanyMember,
  getCompany,
  parseAddCompanyMemberForm,
} from '#/core/b2b/index.server.js';

import { routes } from '#/routes.js';
import { AdminCompanyPage } from '#/ui/admin/companies-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  let company;
  try {
    company = await getCompany(context.params.id);
  } catch (err) {
    if (err.code === 'NOT_FOUND' || err.status === 404) {
      return renderStatusPage(context, 404);
    }
    throw err;
  }

  return renderAdminPage(
    context,
    AdminCompanyPage,
    { company, actionData },
    { title: `${company.name} — Companies`, status }
  );
}

export default createController(routes.admin.companies.$id, {
  actions: {
    show: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      let actionData;
      try {
        if (formData.get('intent') === 'add-member') {
          await addCompanyMember(parseAddCompanyMemberForm(formData));
          actionData = { ok: true };
        } else {
          actionData = { error: 'Unknown action.' };
        }
      } catch (err) {
        actionData = { error: err.message ?? 'Could not update company.' };
      }
      return render(context, {
        actionData,
        status: actionData.error ? 400 : 200,
      });
    },
  },
});
