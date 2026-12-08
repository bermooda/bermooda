// POST /api/admin/v1/scheduled-exports/:id/run — queue export run
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getScheduledExport } from '#/core/exports/index.server.js';
import { queueScheduledExport } from '#/core/exports/job.server.js';

import { routes } from '#/routes.js';

const mapScheduledExportError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function scheduledExportNotFoundResponse() {
  return Response.json(
    { error: 'Scheduled export not found' },
    { status: 404 }
  );
}

async function action({ params }) {
  try {
    await getScheduledExport(params.id);
    queueScheduledExport({ scheduledExportId: params.id });
    return Response.json({ queued: true }, { status: 202 });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return scheduledExportNotFoundResponse();
    }
    return mapScheduledExportError(err);
  }
}

export default createController(routes.api.admin.v1.scheduledExports.$id.run, {
  actions: {
    action,
  },
});
