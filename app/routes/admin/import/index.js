// /admin/import: import products, customers or inventory from a CSV file;
// `?template=<type>` downloads the type's CSV template.

import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  IMPORT_TYPES,
  resolveImportTemplate,
  runImport,
  serializeImportResult,
  validateImportType,
} from '#/core/imports/index.server.js';

import { routes } from '#/routes.js';
import { AdminImportPage } from '#/ui/admin/import-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok?: boolean, error?: string, result?: unknown },
 *   status?: number,
 * }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminImportPage,
    { types: IMPORT_TYPES, actionData },
    { title: 'Import Data', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
function index(context) {
  const template = context.url.searchParams.get('template')?.trim();
  if (!template) return render(context);

  try {
    validateImportType(template);
  } catch (err) {
    if (err.code === 'INVALID_IMPORT_TYPE') {
      return renderStatusPage(context, 400);
    }
    throw err;
  }
  const { csv, filename } = resolveImportTemplate(template);
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  try {
    const formData = await context.request.formData();
    const type = formData.get('type')?.toString();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return render(context, {
        actionData: { error: 'CSV file is required' },
        status: 400,
      });
    }

    const result = await runImport(type, await file.text());
    return render(context, {
      actionData: { ok: true, result: serializeImportResult(result) },
    });
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Import failed.',
      source: 'admin.import',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
}

export default createController(routes.admin.import, {
  actions: { index, action },
});
