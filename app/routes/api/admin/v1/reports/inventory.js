// GET /api/admin/v1/reports/inventory — inventory snapshot analytics
import { createController } from 'remix/router';

import {
  getInventoryMetrics,
  parseReportParams,
} from '#/core/reporting/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseReportParams(url.searchParams);
  const currency = url.searchParams.get('currency') || undefined;
  const thresholdRaw = url.searchParams.get('threshold');
  const threshold = thresholdRaw ? Number(thresholdRaw) : undefined;
  const inventory = await getInventoryMetrics({
    ...params,
    currency,
    threshold: Number.isFinite(threshold) ? threshold : undefined,
  });
  return Response.json({ inventory });
}

export default createController(routes.api.admin.v1.reports.inventory, {
  actions: {
    index,
  },
});
