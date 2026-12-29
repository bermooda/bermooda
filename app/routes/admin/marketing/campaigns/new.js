// /admin/marketing/campaigns/new: create an email campaign for a segment.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  createCampaign,
  listSegments,
  parseCreateCampaignInput,
} from '#/core/marketing/index.server.js';

import { routes } from '#/routes.js';
import { AdminMarketingCampaignPage } from '#/ui/admin/marketing-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const { segments } = await listSegments({ limit: 100 });
  return renderAdminPage(
    context,
    AdminMarketingCampaignPage,
    { segments, actionData },
    { heading: (t) => t('admin.marketing.campaignsNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    await createCampaign(
      parseCreateCampaignInput({
        segmentId: formData.get('segmentId'),
        name: formData.get('name'),
        subject: formData.get('subject'),
        bodyHtml: formData.get('bodyHtml'),
      })
    );
  } catch (err) {
    const error =
      err?.code === 'NOT_FOUND'
        ? 'Selected segment was not found.'
        : adminFormErrorMessage(err, {
            message: 'Could not create campaign.',
            source: 'admin/marketing/campaigns/new',
          });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.marketing.index.href(), 302);
}

export default createController(routes.admin.marketing.campaigns.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
