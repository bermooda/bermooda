// GET /api/admin/v1/audit-logs — list audit log entries
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  listAuditLogs,
  parseAuditListParams,
} from '#/core/audit/index.server.js';
import { DOMAIN_EVENTS } from '#/core/events/names/index.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseAuditListParams(url.searchParams);
  const result = await listAuditLogs(params);

  return Response.json({ ...result, supportedEvents: DOMAIN_EVENTS });
}

export default createController(routes.api.admin.v1.auditLogs, {
  actions: {
    index,
  },
});
