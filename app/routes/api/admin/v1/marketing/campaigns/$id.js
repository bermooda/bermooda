// GET /api/admin/v1/marketing/campaigns/:id — get campaign
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getCampaign } from '#/core/marketing/index.server.js';

import { routes } from '#/routes.js';

const mapCampaignError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function campaignNotFoundResponse() {
  return Response.json({ error: 'Campaign not found' }, { status: 404 });
}

async function show({ params }) {
  try {
    const campaign = await getCampaign(params.id);
    return Response.json({ campaign });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return campaignNotFoundResponse();
    }
    return mapCampaignError(err);
  }
}

export default createController(routes.api.admin.v1.marketing.campaigns.$id, {
  actions: {
    show,
  },
});
