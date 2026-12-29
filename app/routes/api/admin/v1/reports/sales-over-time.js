// GET /api/admin/v1/reports/sales-over-time — daily sales buckets
import { createController } from 'remix/router';

import {
  getSalesOverTime,
  parseReportParams,
  resolveReportCurrency,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const currency = await resolveReportCurrency(params);
  const salesOverTime = await getSalesOverTime({ ...params, currency });
  return Response.json({ currency, salesOverTime });
}

export default createController(routes.api.admin.v1.reports.salesOverTime, {
  actions: {
    index,
  },
});
