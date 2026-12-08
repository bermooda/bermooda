// /admin/marketing: segments, campaigns and abandoned-cart sequences; sending
// a campaign and running the sequence now.

import { createController } from 'remix/router';

import {
  listAbandonedCartSequences,
  listCampaigns,
  listSegments,
  sendCampaign,
} from '#/core/marketing/index.server.js';
import { queueAbandonedCartSequence } from '#/core/marketing/job.server.js';

import { routes } from '#/routes.js';
import { AdminMarketingPage } from '#/ui/admin/marketing-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [submission]
 */
async function render(context, { status } = {}) {
  const [segmentsResult, campaignsResult, sequencesResult] = await Promise.all([
    listSegments({ limit: 100 }),
    listCampaigns({ limit: 100 }),
    listAbandonedCartSequences({ limit: 100 }),
  ]);
  return renderAdminPage(
    context,
    AdminMarketingPage,
    {
      segments: segmentsResult.segments,
      campaigns: campaignsResult.campaigns,
      sequences: sequencesResult.sequences,
    },
    { status }
  );
}

/**
 * The page shows no result (as in React): a refused action answers `400`.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function action(context) {
  const formData = await context.request.formData();
  const intent = formData.get('intent');

  if (intent === 'send-campaign') {
    const campaignId = formData.get('campaignId')?.toString();
    if (!campaignId) return render(context, { status: 400 });
    try {
      await sendCampaign(campaignId);
    } catch (err) {
      if (err.code === 'NOT_FOUND' || err.code === 'CAMPAIGN_ALREADY_SENT') {
        return render(context, { status: 400 });
      }
      throw err;
    }
    return render(context);
  }

  if (intent === 'run-abandoned-cart-sequence') {
    queueAbandonedCartSequence();
    return render(context);
  }

  return render(context, { status: 400 });
}

export default createController(routes.admin.marketing, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
