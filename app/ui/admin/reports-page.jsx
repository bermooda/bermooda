// app/ui/admin/reports-page.jsx
// /admin/reports: sales metrics for a date range, report tables, CSV exports
// and scheduled exports (port of app/routes/admin/reports/index.jsx, same
// markup and classes), and /admin/reports/schedules/new (port of
// app/components/admin/scheduled-export-editor.jsx).

import { getAccess } from '#/ui/admin/access.js';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { Card, CardHeader } from '#/ui/admin/card.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import {
  scrollRegionProps,
  Table,
  TBody,
  Td,
  Th,
  THead,
} from '#/ui/admin/public/table.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { Toolbar } from '#/ui/admin/toolbar.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';

/**
 * A report table in a card (`rows` of display values), or `empty`.
 *
 * @param {import('remix/component').Handle<{
 *   title: string,
 *   headers: string[],
 *   rows: Array<Array<string | number>>,
 *   empty: string,
 * }>} handle
 */
function ReportTable(handle) {
  return () => {
    const { title, headers, rows, empty } = handle.props;
    return (
      <Card padded={false}>
        <div className="border-border border-b px-4 py-3 sm:px-6">
          <h2 className="text-text text-sm font-semibold tracking-tight">
            {title}
          </h2>
        </div>
        {rows.length === 0 ? (
          <p className="text-text-muted px-4 py-6 text-sm sm:px-6">{empty}</p>
        ) : (
          <div {...scrollRegionProps(title)} className="overflow-x-auto">
            <table className="divide-border min-w-full divide-y">
              <THead>
                <tr>
                  {headers.map((header) => (
                    <Th key={header}>{header}</Th>
                  ))}
                </tr>
              </THead>
              <TBody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (
                      <Td key={j} className="text-text">
                        {cell}
                      </Td>
                    ))}
                  </tr>
                ))}
              </TBody>
            </table>
          </div>
        )}
      </Card>
    );
  };
}

/**
 * A text button that posts `intent` for a scheduled export.
 *
 * @param {import('remix/component').Handle<{
 *   id: string,
 *   intent: string,
 *   className: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
function ScheduledExportAction(handle) {
  return () => {
    const { id, intent, className, children } = handle.props;
    return (
      <form method="post" className="inline">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="id" value={id} />
        <button type="submit" className={className}>
          {children}
        </button>
      </form>
    );
  };
}

/**
 * @typedef {object} ScheduledExport
 * @property {string} id
 * @property {string} label
 * @property {string} exportType
 * @property {string} schedule
 * @property {string | Date | null} [lastRunAt]
 * @property {Array<{ id: string, status: string }>} runs
 */

/**
 * @param {import('remix/component').Handle<{
 *   report: {
 *     overview: Awaited<ReturnType<typeof import('#/core/reporting/index.server.js').getOverviewMetrics>>,
 *     salesOverTime: Array<Record<string, any>>,
 *     salesByProduct: Array<Record<string, any>>,
 *     salesByCategory: Array<Record<string, any>>,
 *   },
 *   scheduledExports: ScheduledExport[],
 *   filters: { startDate: string, endDate: string },
 *   defaultCurrency: string,
 *   exportTypes: string[],
 * }>} handle
 */
export function AdminReportsPage(handle) {
  return () => {
    const t = getT(handle);
    const { can, canOpen } = getAccess(handle);
    const canExport = canOpen('/admin/reports/export');
    const canSchedule = can('exports:write');
    const formatPrice = getFormatPrice(handle);
    const { report, scheduledExports, filters, exportTypes, defaultCurrency } =
      handle.props;
    const { overview, salesOverTime, salesByProduct, salesByCategory } = report;
    const { currency } = overview;
    const currencies = [
      ...new Set([
        defaultCurrency,
        ...overview.byCurrency.map((row) => row.currency),
        currency,
      ]),
    ];

    const exportQuery = new URLSearchParams();
    if (filters.startDate) exportQuery.set('startDate', filters.startDate);
    if (filters.endDate) exportQuery.set('endDate', filters.endDate);

    const scheduleColumns = [
      t('admin.reports.index.col.label'),
      t('admin.reports.index.col.type'),
      t('admin.reports.index.col.schedule'),
      t('admin.reports.index.col.lastRun'),
      t('admin.reports.index.col.actions'),
    ];

    return (
      <div className="space-y-8">
        <PageHeader
          title={t('admin.reports.index.title')}
          subtitle={t('admin.reports.index.subtitle')}
        />

        <Toolbar className="border-border rounded-xl border shadow-xs sm:px-4">
          <form
            method="get"
            className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
          >
            <Field
              label={t('admin.reports.index.startDate')}
              htmlFor="startDate"
              className="space-y-1"
            >
              <Input
                id="startDate"
                type="date"
                name="startDate"
                defaultValue={filters.startDate}
              />
            </Field>
            <Field
              label={t('admin.reports.index.endDate')}
              htmlFor="endDate"
              className="space-y-1"
            >
              <Input
                id="endDate"
                type="date"
                name="endDate"
                defaultValue={filters.endDate}
              />
            </Field>
            {currencies.length > 1 ? (
              <Field
                label={t('admin.reports.index.currency')}
                htmlFor="currency"
                className="space-y-1"
              >
                <Select id="currency" name="currency" defaultValue={currency}>
                  {currencies.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Button type="submit">{t('admin.reports.index.apply')}</Button>
          </form>
        </Toolbar>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={t('admin.reports.index.metric.revenue')}
            value={formatPrice(overview.revenueCents, currency)}
            hint={t('admin.reports.index.metric.paidOrdersSub', {
              count: overview.paidOrders,
            })}
          />
          <Stat
            label={t('admin.reports.index.metric.aov')}
            value={formatPrice(overview.aovCents, currency)}
          />
          <Stat
            label={t('admin.reports.index.metric.tax')}
            value={formatPrice(overview.taxCents, currency)}
          />
          <Stat
            label={t('admin.reports.index.metric.discounts')}
            value={formatPrice(overview.discountCents, currency)}
          />
          <Stat
            label={t('admin.reports.index.metric.refunds')}
            value={formatPrice(overview.refundCents, currency)}
            hint={t('admin.reports.index.metric.refundsSub', {
              count: overview.refundCount,
            })}
          />
          <Stat
            label={t('admin.reports.index.metric.totalOrders')}
            value={overview.orderCount.toLocaleString('en')}
          />
          <Stat
            label={t('admin.reports.index.metric.conversion')}
            value={`${overview.conversionRate}%`}
            hint={t('admin.reports.index.metric.conversionSub', {
              completed: overview.completedCheckouts,
              started: overview.startedCheckouts,
            })}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ReportTable
            title={t('admin.reports.index.salesOverTime')}
            headers={[
              t('admin.reports.index.col.date'),
              t('admin.reports.index.col.orders'),
              t('admin.reports.index.col.revenue'),
              t('admin.reports.index.col.tax'),
              t('admin.reports.index.col.discounts'),
            ]}
            rows={salesOverTime.map((row) => [
              row.date,
              row.orders,
              formatPrice(row.revenueCents, currency),
              formatPrice(row.taxCents, currency),
              formatPrice(row.discountCents, currency),
            ])}
            empty={t('admin.reports.index.emptySales')}
          />
          <ReportTable
            title={t('admin.reports.index.topProducts')}
            headers={[
              t('admin.reports.index.col.product'),
              t('admin.reports.index.col.qty'),
              t('admin.reports.index.col.revenue'),
            ]}
            rows={salesByProduct.map((row) => [
              row.title,
              row.quantity,
              formatPrice(row.revenueCents, currency),
            ])}
            empty={t('admin.reports.index.emptyProducts')}
          />
          <ReportTable
            title={t('admin.reports.index.salesByCategory')}
            headers={[
              t('admin.reports.index.col.category'),
              t('admin.reports.index.col.revenue'),
            ]}
            rows={salesByCategory.map((row) => [
              row.title,
              formatPrice(row.revenueCents, currency),
            ])}
            empty={t('admin.reports.index.emptyCategories')}
          />
        </div>

        <Card>
          <CardHeader
            title={t('admin.reports.index.csvExports')}
            description={t('admin.reports.index.csvExportsDescription')}
            action={
              <NewLink
                href="/admin/reports/schedules/new"
                label={t('admin.reports.index.scheduleExport')}
                variant="card"
              />
            }
          />
          <div className="flex flex-wrap gap-2">
            {(canExport ? exportTypes : []).map((type) => {
              const params = new URLSearchParams(exportQuery);
              params.set('type', type);
              return (
                <a
                  key={type}
                  href={`/admin/reports/export?${params.toString()}`}
                  className="border-border bg-surface text-text hover:bg-surface-2 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm transition"
                  data-rmx-document=""
                >
                  {t('admin.reports.index.exportType', { type })}
                </a>
              );
            })}
          </div>

          {scheduledExports.length > 0 ? (
            <Table className="mt-6">
              <THead>
                <tr>
                  {scheduleColumns.map((col) => (
                    <Th key={col}>{col}</Th>
                  ))}
                </tr>
              </THead>
              <TBody>
                {scheduledExports.map((exp) => (
                  <tr key={exp.id}>
                    <Td className="text-text font-medium">{exp.label}</Td>
                    <Td>{exp.exportType}</Td>
                    <Td className="capitalize">{exp.schedule}</Td>
                    <Td>
                      {exp.lastRunAt
                        ? new Date(exp.lastRunAt).toLocaleString('en')
                        : t('admin.reports.index.never')}
                    </Td>
                    <Td>
                      <div className="flex gap-3">
                        {canSchedule ? (
                          <ScheduledExportAction
                            id={exp.id}
                            intent="run-scheduled-export"
                            className="text-accent text-xs font-medium hover:underline"
                          >
                            {t('admin.reports.index.runNow')}
                          </ScheduledExportAction>
                        ) : null}
                        {canExport && exp.runs[0]?.hasFileContent ? (
                          <a
                            href={`/admin/reports/export?runId=${exp.runs[0].id}`}
                            className="text-text-muted hover:text-text text-xs font-medium hover:underline"
                            data-rmx-document=""
                          >
                            {t('admin.reports.index.download')}
                          </a>
                        ) : null}
                        {canSchedule ? (
                          <ScheduledExportAction
                            id={exp.id}
                            intent="delete-scheduled-export"
                            className="text-danger text-xs font-medium hover:underline"
                          >
                            {t('admin.reports.index.delete')}
                          </ScheduledExportAction>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          ) : null}
        </Card>
      </div>
    );
  };
}

/**
 * /admin/reports/schedules/new: the scheduled export form.
 *
 * @param {import('remix/component').Handle<{
 *   exportTypes: string[],
 *   exportSchedules: string[],
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewScheduledExportPage(handle) {
  return () => {
    const t = getT(handle);
    const { exportTypes, exportSchedules, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.reports.index.title'),
                  href: '/admin/reports',
                },
                { label: t('admin.reports.schedulesNew.breadcrumb') },
              ]}
            />
          }
          title={t('admin.reports.schedulesNew.title')}
          subtitle={t('admin.reports.schedulesNew.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="scheduled-export-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.reports.schedulesNew.cardTitle')}
              description={t('admin.reports.schedulesNew.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.reports.schedulesNew.label')}
                  htmlFor="export-label"
                >
                  <Input
                    id="export-label"
                    name="label"
                    required
                    placeholder={t(
                      'admin.reports.schedulesNew.labelPlaceholder'
                    )}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.reports.schedulesNew.exportType')}
                  htmlFor="export-type"
                >
                  <Select
                    id="export-type"
                    name="exportType"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      {t('admin.reports.schedulesNew.selectType')}
                    </option>
                    {exportTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.reports.schedulesNew.schedule')}
                  htmlFor="export-schedule"
                >
                  <Select
                    id="export-schedule"
                    name="schedule"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      {t('admin.reports.schedulesNew.selectSchedule')}
                    </option>
                    {exportSchedules.map((scheduleOption) => (
                      <option key={scheduleOption} value={scheduleOption}>
                        {scheduleOption}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.reports.schedulesNew.recipientEmail')}
                  htmlFor="export-email"
                  hint={t('admin.reports.schedulesNew.recipientHint')}
                >
                  <Input
                    id="export-email"
                    name="recipientEmail"
                    type="email"
                    placeholder={t(
                      'admin.reports.schedulesNew.recipientPlaceholder'
                    )}
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/reports"
          form="scheduled-export-editor-form"
          submitLabel={t('admin.reports.schedulesNew.create')}
        />
      </div>
    );
  };
}
