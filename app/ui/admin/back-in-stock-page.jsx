// app/ui/admin/back-in-stock-page.jsx
// /admin/back-in-stock: back-in-stock subscriptions with search, status
// pills and removal (port of app/routes/admin/back-in-stock/index.jsx, same
// markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { FilterPills } from '#/ui/admin/filter-pills.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { BellAlertIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   subscriptions: Array<{
 *     id: string,
 *     productTitle?: string | null,
 *     variantSku?: string | null,
 *     variantId: string,
 *     email: string,
 *     notifiedAt?: string | Date | null,
 *     createdAt?: string | Date | null,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   status: string,
 *   statusFilters: { value: string, href: string }[],
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminBackInStockPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      subscriptions,
      total,
      page,
      totalPages,
      status,
      statusFilters,
      q,
      search,
    } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.backInStock.index.title')}
          subtitle={t('admin.backInStock.index.subtitle')}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.backInStock.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
            hiddenFields={{ status }}
          />
          <ToolbarGroup>
            <FilterPills
              options={statusFilters.map((filter) => ({
                ...filter,
                label: t(`admin.backInStock.index.tab.${filter.value}`),
              }))}
              value={status}
              ariaLabel={t('admin.backInStock.index.col.status')}
            />
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.backInStock.index.resultsOne', { count: total })
                : t('admin.backInStock.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {subscriptions.length === 0 ? (
          <EmptyState
            icon={BellAlertIcon}
            title={
              q
                ? t('admin.backInStock.index.emptyTitleSearch')
                : t('admin.backInStock.index.emptyTitle')
            }
            description={
              q
                ? t('admin.backInStock.index.emptyDescriptionSearch')
                : t('admin.backInStock.index.emptyDescription')
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.backInStock.index.col.product')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.backInStock.index.col.variant')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.backInStock.index.col.email')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.backInStock.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.backInStock.index.col.created')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.backInStock.index.col.actions')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {subscriptions.map((subscription) => {
                const label = subscription.productTitle ?? '—';
                return (
                  <Tr key={subscription.id}>
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="block truncate font-medium">
                          {label}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal sm:hidden">
                          {subscription.variantSku ?? subscription.variantId}
                        </span>
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="text-text-muted hidden px-3 py-4 font-mono text-sm sm:table-cell"
                    >
                      {subscription.variantSku ?? subscription.variantId}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      {subscription.email}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge
                        tone={subscription.notifiedAt ? 'neutral' : 'warn'}
                      >
                        {subscription.notifiedAt
                          ? t('admin.backInStock.index.status.notified')
                          : t('admin.backInStock.index.status.pending')}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatShortDate(subscription.createdAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <form method="post" className="inline">
                        <input type="hidden" name="intent" value="delete" />
                        <input
                          type="hidden"
                          name="id"
                          value={subscription.id}
                        />
                        <button
                          type="submit"
                          className="text-danger hover:text-danger/80"
                        >
                          {t('admin.backInStock.index.remove')}
                          <span className="sr-only">, {label}</span>
                        </button>
                      </form>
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
