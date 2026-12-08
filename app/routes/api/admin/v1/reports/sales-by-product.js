// GET /api/admin/v1/reports/sales-by-product — top products by revenue
import { createController } from 'remix/router';

import {
  getSalesByProduct,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const salesByProduct = await getSalesByProduct(params);
  return Response.json({ salesByProduct });
}

export default createController(routes.api.admin.v1.reports.salesByProduct, {
  actions: {
    index,
  },
});
