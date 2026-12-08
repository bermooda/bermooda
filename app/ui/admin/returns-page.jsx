// app/ui/admin/returns-page.jsx
// /admin/returns (port of app/routes/admin/returns/index.jsx, same markup and
// classes): the returns with status filter pills; each row opens its order.

import { ReturnStatusBadge } from '#/ui/admin/badge.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { FilterPills } from '#/ui/admin/filter-pills.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { ArrowUturnLeftIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {string} status
 * @param {(key: string) => string} t
 */
function returnStatusLabel(status, t) {
  const key = `admin.returns.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/**
 * @param {string | null | undefined} resolution
 * @param {(key: string) => string} t
 */
function resolutionLabel(resolution, t) {
  if (!resolution) return '—';
  const key = `admin.returns.resolution.${resolution}`;
  const label = t(key);
  return label === key ? resolution : label;
}

/**
 * @param {import('remix/component').Handle<{
 *   returns: Array<{
 *     id: string,
 *     orderId: string,
 *     status: string,
 *     resolution: string | null,
 *     createdAt: string,
 *     order: { orderNumber?: string, email?: string } | null,
 *     lines: Array<{ title: string | null }>,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   status: string,
 *   statusFilters: Array<{ value: string, href: string }>,
 *   search: string,
 * }>} handle `status` is empty without a filter; `statusFilters` lists every
 *   status (the first, empty, is "All"); `search` is the request's query
 *   string (kept by paging)
 */
export function AdminReturnsPage(handle) {
  return () => {
    const t = getT(handle);
    const { returns, total, page, totalPages, status, statusFilters, search } =
      handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.returns.index.title')}
          subtitle={t('admin.returns.index.subtitle')}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <ToolbarGroup>
            <FilterPills
              options={statusFilters.map((filter) => ({
                ...filter,
                label: filter.value
                  ? returnStatusLabel(filter.value, t)
                  : t('admin.returns.index.tabAll'),
              }))}
              value={status}
              ariaLabel={t('admin.returns.index.col.status')}
            />
          </ToolbarGroup>
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.returns.index.resultsOne', { count: total })
                : t('admin.returns.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {returns.length === 0 ? (
          <EmptyState
            icon={ArrowUturnLeftIcon}
            title={t('admin.returns.index.emptyTitle')}
            description={
              status
                ? t('admin.returns.index.emptyDescriptionStatus', {
                    status: returnStatusLabel(status, t),
                  })
                : t('admin.returns.index.emptyDescription')
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.returns.index.col.order')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.returns.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.returns.index.col.customer')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.returns.index.col.resolution')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                  {t('admin.returns.index.col.items')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.returns.index.col.date')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.returns.index.col.view')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {returns.map((ret) => {
                const orderLabel =
                  ret.order?.orderNumber ?? ret.orderId.slice(-8);
                const href = `/admin/orders/${ret.orderId}`;
                return (
                  <Tr
                    key={ret.id}
                    role="link"
                    tabIndex={0}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {orderLabel}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {ret.id.slice(0, 8)}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <ReturnStatusBadge status={ret.status} />
                    </Td>
                    <Td
                      sticky
                      className="text-text-muted hidden px-3 py-4 sm:table-cell"
                    >
                      {ret.order?.email ?? '—'}
                    </Td>
                    <Td sticky className="hidden px-3 py-4 md:table-cell">
                      {resolutionLabel(ret.resolution, t)}
                    </Td>
                    <Td
                      sticky
                      className="text-text-muted hidden max-w-xs truncate px-3 py-4 whitespace-normal lg:table-cell"
                    >
                      {ret.lines
                        .map(
                          (line) =>
                            line.title ?? t('admin.returns.index.itemFallback')
                        )
                        .join(', ')}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatShortDate(ret.createdAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.returns.index.view')}
                        <span className="sr-only">, {orderLabel}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}

        <Pagination page={page} totalPages={totalPages} search={search} />
      </div>
    );
  };
}
