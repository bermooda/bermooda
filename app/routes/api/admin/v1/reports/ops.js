// GET /api/admin/v1/reports/ops — abandoned checkouts, recent orders, low stock
import { createController } from 'remix/router';

import {
  getOpsMetrics,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const ops = await getOpsMetrics(params);
  return Response.json({ ops });
}

export default createController(routes.api.admin.v1.reports.ops, {
  actions: {
    index,
  },
});
