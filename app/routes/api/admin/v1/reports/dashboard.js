// GET /api/admin/v1/reports/dashboard — sales analytics dashboard payload
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  getDashboardReport,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const report = await getDashboardReport(params);

  return Response.json({ report });
}

export default createController(routes.api.admin.v1.reports.dashboard, {
  actions: {
    index,
  },
});
