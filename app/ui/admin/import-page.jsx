// app/ui/admin/import-page.jsx
// /admin/import (port of app/routes/admin/import/index.jsx, same markup and
// classes): CSV templates to download and the import form with its result.

import { Card } from '#/ui/admin/card.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { ArrowDownTrayIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   types: readonly string[],
 *   actionData?: { ok?: boolean, error?: string, result?: unknown },
 * }>} handle
 */
export function AdminImportPage(handle) {
  return () => {
    const t = getT(handle);
    const { types, actionData } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.import.index.title')}
          subtitle={t('admin.import.index.subtitle')}
          actions={types.map((type) => (
            <a
              key={type}
              href={`/admin/import?template=${type}`}
              className="border-border bg-surface text-text hover:bg-surface-2 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm transition"
              data-rmx-document=""
            >
              <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" />
              {t('admin.import.index.downloadTemplate', { type })}
            </a>
          ))}
        />

        <Card className="max-w-lg">
          <form
            method="post"
            encType="multipart/form-data"
            className="space-y-4"
          >
            <Field label={t('admin.import.index.importType')} htmlFor="type">
              <Select id="type" name="type" defaultValue="products">
                {types.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('admin.import.index.csvFile')} htmlFor="file">
              <Input
                id="file"
                name="file"
                type="file"
                accept=".csv,text/csv"
                required
              />
            </Field>
            <PendingButton>{t('admin.import.index.submit')}</PendingButton>
          </form>
        </Card>

        {actionData?.error ? (
          <div className="mt-4 max-w-lg">
            <ErrorAlert message={actionData.error} />
          </div>
        ) : null}
        {actionData?.ok ? (
          <pre className="border-border bg-surface-2 text-text mt-4 max-w-2xl overflow-auto rounded-lg border p-4 text-xs">
            {JSON.stringify(actionData.result, null, 2)}
          </pre>
        ) : null}
      </div>
    );
  };
}
