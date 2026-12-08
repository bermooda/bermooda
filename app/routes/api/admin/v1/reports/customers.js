// GET /api/admin/v1/reports/customers — customer analytics
import { createController } from 'remix/router';

import {
  getCustomerMetrics,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const customers = await getCustomerMetrics(params);
  return Response.json({ customers });
}

export default createController(routes.api.admin.v1.reports.customers, {
  actions: {
    index,
  },
});
