// /admin/reports/export: CSV download of an export type for a date range
// (`type`, `startDate`, `endDate`) or of a scheduled export run (`runId`).

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { recordAdminAudit } from '#/core/audit/index.server.js';
import {
  parseExportDownloadParams,
  resolveExportDownload,
} from '#/core/exports/index.server.js';

import { routes } from '#/routes.js';
import { renderStatusPage } from '#/ui/page.server.jsx';

export default createController(routes.admin.reports.export, {
  actions: {
    async index(context) {
      const user = context.get(adminAuthContext);
      try {
        const params = parseExportDownloadParams(context.url.searchParams);
        const { csv, filename, auditEntityId, auditMetadata } =
          await resolveExportDownload(params);

        await recordAdminAudit({
          user,
          action: 'export.downloaded',
          entityType: 'export',
          entityId: auditEntityId,
          metadata: auditMetadata,
        });

        return new Response(csv, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
          },
        });
      } catch (err) {
        if (err.code === 'NOT_FOUND' || err.code === 'INVALID_REQUEST') {
          return renderStatusPage(context, err.status ?? 404);
        }
        throw err;
      }
    },
  },
});
