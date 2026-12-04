// GET /api/admin/v1/marketing/campaigns — list campaigns
// POST /api/admin/v1/marketing/campaigns — create campaign
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  jsonDomainError,
  jsonListResponse,
  parseAdminListPagination,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import { createCampaign, listCampaigns } from '#/core/marketing/index.server';

import { routes } from '#/routes';

const mapCampaignError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams, {
    limit: 50,
  });

  const { campaigns, total } = await listCampaigns({ page, limit });
  return jsonListResponse('campaigns', {
    items: campaigns,
    total,
    page,
    limit,
  });
}

async function create({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const campaign = await createCampaign(parsed.body);
    return Response.json({ campaign }, { status: 201 });
  } catch (err) {
    if (err.code === 'CAMPAIGN_INVALID') {
      return jsonDomainError(err);
    }
    if (err.code === 'NOT_FOUND') {
      return Response.json({ error: 'Segment not found' }, { status: 404 });
    }
    return mapCampaignError(err);
  }
}

export default createController(routes.api.admin.v1.marketing.campaigns, {
  actions: {
    index,
    create,
  },
});
