// /admin/reports/schedules/new: create a scheduled export (label, type,
// schedule, optional recipient email).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { recordAdminAudit } from '#/core/audit/index.server.js';
import {
  createScheduledExport,
  EXPORT_SCHEDULES,
  EXPORT_TYPES,
  parseCreateScheduledExportInput,
} from '#/core/exports/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminNewScheduledExportPage } from '#/ui/admin/reports-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminNewScheduledExportPage,
    {
      exportTypes: EXPORT_TYPES,
      exportSchedules: EXPORT_SCHEDULES,
      actionData,
    },
    { heading: (t) => t('admin.reports.schedulesNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const user = context.get(adminAuthContext);
  const formData = await context.request.formData();
  const label = formData.get('label')?.toString().trim();
  const exportType = formData.get('exportType')?.toString();
  const schedule = formData.get('schedule')?.toString();
  const recipientEmail =
    formData.get('recipientEmail')?.toString().trim() || null;
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (!label || !exportType || !schedule) {
    return fail('Label, export type, and schedule are required.');
  }

  try {
    const input = parseCreateScheduledExportInput({
      label,
      exportType,
      schedule,
      recipientEmail,
    });
    const created = await createScheduledExport(input);
    await recordAdminAudit({
      user,
      action: 'scheduled_export.created',
      entityType: 'scheduled_export',
      entityId: created.id,
      metadata: { label, exportType, schedule },
    });
    return redirect(routes.admin.reports.index.href(), 302);
  } catch (err) {
    return fail(err.message);
  }
}

export default createController(routes.admin.reports.schedules.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
