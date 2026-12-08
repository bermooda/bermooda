// /admin/marketing/segments/new: create a customer segment.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import {
  createSegment,
  parseCreateSegmentInput,
  parseSegmentRulesFromForm,
} from '#/core/marketing/index.server';
import { listCustomerGroups } from '#/core/pricing/index.server';

import { routes } from '#/routes';
import { AdminMarketingSegmentPage } from '#/ui/admin/marketing-page';
import { renderAdminPage } from '#/ui/admin/page.server';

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
    { status }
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
    if (err.code === 'NAME_REQUIRED') {
      return render(context, {
        actionData: { error: err.message },
        status: 400,
      });
    }
    throw err;
  }
  return redirect(routes.admin.marketing.index.href(), 302);
}

export default createController(routes.admin.marketing.segments.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
