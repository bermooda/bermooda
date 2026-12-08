// GET /api/admin/v1/reports/overview — sales overview KPIs
import { createController } from 'remix/router';

import {
  getOverviewMetrics,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const overview = await getOverviewMetrics(params);
  return Response.json({ overview });
}

export default createController(routes.api.admin.v1.reports.overview, {
  actions: {
    index,
  },
});
