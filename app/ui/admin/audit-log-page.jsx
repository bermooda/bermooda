// app/ui/admin/audit-log-page.jsx
// /admin/audit-log: the paginated audit trail with action and entity type
// filters (port of app/routes/admin/audit-log.jsx, same markup and classes).

import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatDateTime } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Input } from '#/ui/public/form.jsx';
import { ClipboardDocumentListIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {object} AuditLogEntry
 * @property {string} id
 * @property {string | Date} createdAt
 * @property {string} actorType
 * @property {string | null} [actorEmail]
 * @property {string} action
 * @property {string | null} [entityType]
 * @property {string | null} [entityId]
 * @property {unknown} [diff]
 * @property {unknown} [metadata]
 */

/**
 * @param {import('remix/component').Handle<{
 *   auditLogs: AuditLogEntry[],
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   actionFilter: string,
 *   entityTypeFilter: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminAuditLogPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      auditLogs,
      total,
      page,
      totalPages,
      actionFilter,
      entityTypeFilter,
      search,
    } = handle.props;
    const hasFilter = Boolean(actionFilter) || Boolean(entityTypeFilter);

    return (
      <div>
        <PageHeader
          title={t('admin.auditLog.title')}
          subtitle={t('admin.auditLog.subtitle', {
            total: total.toLocaleString('en'),
          })}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <form
            method="get"
            className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <Input
              type="text"
              name="action"
              defaultValue={actionFilter}
              placeholder={t('admin.auditLog.filter.actionPlaceholder')}
              aria-label={t('admin.auditLog.filter.action')}
              className="w-full sm:max-w-xs"
            />
            <Input
              type="text"
              name="entityType"
              defaultValue={entityTypeFilter}
              placeholder={t('admin.auditLog.filter.entityTypePlaceholder')}
              aria-label={t('admin.auditLog.filter.entityType')}
              className="w-full sm:max-w-xs"
            />
            <Button type="submit" variant="secondary">
              {t('admin.auditLog.filter.submit')}
            </Button>
          </form>
          <ToolbarGroup>
            <span className="text-text-muted text-sm whitespace-nowrap">
              {total === 1
                ? t('admin.auditLog.resultsOne', { count: total })
                : t('admin.auditLog.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {auditLogs.length === 0 ? (
          <EmptyState
            icon={ClipboardDocumentListIcon}
            title={t('admin.auditLog.emptyTitle')}
            description={
              hasFilter
                ? t('admin.auditLog.emptyDescriptionFilter')
                : t('admin.auditLog.emptyDescription')
            }
          />
        ) : (
          <Table
            variant="sticky"
            scrollLabel={t('admin.auditLog.title')}
            className="mt-2"
          >
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.auditLog.col.when')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.auditLog.col.actor')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.auditLog.col.action')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.auditLog.col.entity')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                  {t('admin.auditLog.col.details')}
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {auditLogs.map((entry) => (
                <Tr key={entry.id}>
                  <Td
                    sticky
                    className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                  >
                    <span className="block tabular-nums">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </Td>
                  <Td sticky className="px-3 py-4">
                    <span className="block min-w-0">
                      <span className="block truncate font-medium capitalize">
                        {entry.actorType}
                      </span>
                      {entry.actorEmail ? (
                        <span className="text-text-muted mt-0.5 block truncate text-xs font-normal">
                          {entry.actorEmail}
                        </span>
                      ) : null}
                    </span>
                  </Td>
                  <Td sticky className="px-3 py-4 font-mono text-sm">
                    {entry.action}
                  </Td>
                  <Td sticky className="hidden px-3 py-4 md:table-cell">
                    {entry.entityType ? (
                      <span className="block min-w-0">
                        <span className="block truncate">
                          {entry.entityType}
                        </span>
                        {entry.entityId ? (
                          <span className="text-text-muted mt-0.5 block truncate font-mono text-xs">
                            {entry.entityId}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </Td>
                  <Td
                    sticky
                    className="text-text-muted hidden max-w-xs truncate px-3 py-4 font-mono text-xs lg:table-cell"
                  >
                    {entry.diff
                      ? JSON.stringify(entry.diff)
                      : entry.metadata
                        ? JSON.stringify(entry.metadata)
                        : '—'}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}

        <Pagination page={page} totalPages={totalPages} search={search} />
      </div>
    );
  };
}
