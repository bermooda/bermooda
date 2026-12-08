// /admin/reports: sales metrics for a date range, CSV exports and the
// scheduled exports (run now, delete).

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { recordAdminAudit } from '#/core/audit/index.server.js';
import {
  deleteScheduledExport,
  EXPORT_TYPES,
  listScheduledExports,
} from '#/core/exports/index.server.js';
import { queueScheduledExport } from '#/core/exports/job.server.js';
import {
  getDashboardReport,
  parseReportParams,
} from '#/core/reporting/index.server.js';
import { get } from '#/core/settings/index.server.js';

import { routes } from '#/routes.js';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminReportsPage } from '#/ui/admin/reports-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const params = parseReportParams(context.url.searchParams);
  const [report, scheduledExportList, defaultCurrency] = await Promise.all([
    getDashboardReport(params),
    listScheduledExports({ limit: 100 }),
    get('defaultCurrency'),
  ]);

  return renderAdminPage(
    context,
    AdminReportsPage,
    {
      report,
      scheduledExports: scheduledExportList.scheduledExports,
      filters: {
        startDate: params.startDate ?? '',
        endDate: params.endDate ?? '',
      },
      defaultCurrency: defaultCurrency ?? 'USD',
      exportTypes: EXPORT_TYPES,
    },
    {
      title: 'Reports — Admin',
      description: 'Store analytics and data exports',
      status,
    }
  );
}

/**
 * `intent` = `run-scheduled-export` | `delete-scheduled-export`, with `id`.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function action(context) {
  const user = context.get(adminAuthContext);
  const formData = await context.request.formData();
  const intent = formData.get('intent');
  const id = formData.get('id')?.toString();
  // The React page showed no error; the page renders unchanged.
  const fail = () => render(context, { status: 400 });

  if (intent === 'run-scheduled-export') {
    if (!id) return fail();
    queueScheduledExport({ scheduledExportId: id });
    await recordAdminAudit({
      user,
      action: 'scheduled_export.queued',
      entityType: 'scheduled_export',
      entityId: id,
    });
    return redirectToList(context);
  }

  if (intent === 'delete-scheduled-export') {
    if (!id) return fail();
    try {
      await deleteScheduledExport(id);
    } catch (err) {
      if (err.code === 'NOT_FOUND') return fail();
      throw err;
    }
    await recordAdminAudit({
      user,
      action: 'scheduled_export.deleted',
      entityType: 'scheduled_export',
      entityId: id,
    });
    return redirectToList(context);
  }

  return fail();
}

export default createController(routes.admin.reports, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
