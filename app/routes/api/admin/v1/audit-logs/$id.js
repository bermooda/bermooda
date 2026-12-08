// GET /api/admin/v1/audit-logs/:id — get a single audit log entry
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getAuditLog } from '#/core/audit/index.server.js';

import { routes } from '#/routes.js';

const mapAuditLogError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const auditLog = await getAuditLog(params.id);
    return Response.json({ auditLog });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return Response.json(
        { error: 'Audit log entry not found' },
        { status: 404 }
      );
    }
    return mapAuditLogError(err);
  }
}

export default createController(routes.api.admin.v1.auditLogs.$id, {
  actions: {
    show,
  },
});
