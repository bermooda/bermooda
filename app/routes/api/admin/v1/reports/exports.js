// GET /api/admin/v1/reports/exports — scheduled export health metrics
import { createController } from 'remix/router';

import {
  getExportMetrics,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const exports = await getExportMetrics(params);
  return Response.json({ exports });
}

export default createController(routes.api.admin.v1.reports.exports, {
  actions: {
    index,
  },
});
