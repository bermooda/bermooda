// POST /api/admin/v1/marketing/campaigns/:id/send — send campaign
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { sendCampaign } from '#/core/marketing/index.server.js';

import { routes } from '#/routes.js';

const mapSendCampaignError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function campaignNotFoundResponse() {
  return Response.json({ error: 'Campaign not found' }, { status: 404 });
}

async function action({ params }) {
  try {
    const result = await sendCampaign(params.id);
    return Response.json(result);
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return campaignNotFoundResponse();
    }
    return mapSendCampaignError(err);
  }
}

export default createController(
  routes.api.admin.v1.marketing.campaigns.$id.send,
  {
    actions: {
      action,
    },
  }
);
