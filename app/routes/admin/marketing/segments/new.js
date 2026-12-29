// /admin/marketing/segments/new: create a customer segment.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  createSegment,
  parseCreateSegmentInput,
  parseSegmentRulesFromForm,
} from '#/core/marketing/index.server.js';
import { listCustomerGroups } from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { AdminMarketingSegmentPage } from '#/ui/admin/marketing-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const groups = await listCustomerGroups();
  return renderAdminPage(
    context,
    AdminMarketingSegmentPage,
    { groups, actionData },
    { heading: (t) => t('admin.marketing.segmentsNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    await createSegment(
      parseCreateSegmentInput({
        name: formData.get('name'),
        rules: parseSegmentRulesFromForm(formData),
      })
    );
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not create segment.',
      source: 'admin/marketing/segments/new',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.marketing.index.href(), 302);
}

export default createController(routes.admin.marketing.segments.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
