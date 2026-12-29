// GET /api/admin/v1/reports/sales-by-product — top products by revenue
import { createController } from 'remix/router';

import {
  getSalesByProduct,
  parseReportParams,
  resolveReportCurrency,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const currency = await resolveReportCurrency(params);
  const salesByProduct = await getSalesByProduct({ ...params, currency });
  return Response.json({ currency, salesByProduct });
}

export default createController(routes.api.admin.v1.reports.salesByProduct, {
  actions: {
    index,
  },
});
