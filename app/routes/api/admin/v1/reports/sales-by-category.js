// GET /api/admin/v1/reports/sales-by-category — revenue by category
import { createController } from 'remix/router';

import {
  getSalesByCategory,
  parseReportParams,
  resolveReportCurrency,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const currency = await resolveReportCurrency(params);
  const salesByCategory = await getSalesByCategory({ ...params, currency });
  return Response.json({ currency, salesByCategory });
}

export default createController(routes.api.admin.v1.reports.salesByCategory, {
  actions: {
    index,
  },
});
