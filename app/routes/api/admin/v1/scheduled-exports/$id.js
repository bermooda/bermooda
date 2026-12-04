// GET /api/admin/v1/scheduled-exports/:id — get scheduled export
// DELETE /api/admin/v1/scheduled-exports/:id — delete scheduled export
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  deleteScheduledExport,
  getScheduledExport,
} from '#/core/exports/index.server';

import { routes } from '#/routes';

const mapScheduledExportError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

function scheduledExportNotFoundResponse() {
  return Response.json(
    { error: 'Scheduled export not found' },
    { status: 404 }
  );
}

async function show({ params }) {
  try {
    const scheduledExport = await getScheduledExport(params.id);
    return Response.json({ scheduledExport });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return scheduledExportNotFoundResponse();
    }
    return mapScheduledExportError(err);
  }
}

async function destroy({ request, params }) {
  const methodError = requireMethod(request, 'DELETE');
  if (methodError) return methodError;

  try {
    await deleteScheduledExport(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return scheduledExportNotFoundResponse();
    }
    return mapScheduledExportError(err);
  }
}

export default createController(routes.api.admin.v1.scheduledExports.$id, {
  actions: {
    show,
    destroy,
  },
});
