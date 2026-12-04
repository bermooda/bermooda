// GET /api/admin/v1/reports/sales-by-category — revenue by category
import { createController } from 'remix/router';

import {
  getSalesByCategory,
  parseReportParams,
} from '#/core/reporting/index.server';

import { routes } from '#/routes';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const salesByCategory = await getSalesByCategory(params);
  return Response.json({ salesByCategory });
}

export default createController(routes.api.admin.v1.reports.salesByCategory, {
  actions: {
    index,
  },
});
