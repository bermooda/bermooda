// app/ui/admin/wishlists-page.jsx
// /admin/wishlists: wishlist items with search and removal (port of
// app/routes/admin/wishlists/index.jsx, same markup and classes).

import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { HeartIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   items: Array<{
 *     id: string,
 *     productTitle?: string | null,
 *     variantSku?: string | null,
 *     variantId: string,
 *     customerId?: string | null,
 *     customer?: { email?: string } | null,
 *     createdAt?: string | Date | null,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminWishlistsPage(handle) {
  return () => {
    const t = getT(handle);
    const { items, total, page, totalPages, q, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.wishlists.index.title')}
          subtitle={t('admin.wishlists.index.subtitle')}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.wishlists.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.wishlists.index.resultsOne', { count: total })
                : t('admin.wishlists.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {items.length === 0 ? (
          <EmptyState
            icon={HeartIcon}
            title={
              q
                ? t('admin.wishlists.index.emptyTitleSearch')
                : t('admin.wishlists.index.emptyTitle')
            }
            description={
              q
                ? t('admin.wishlists.index.emptyDescriptionSearch')
                : t('admin.wishlists.index.emptyDescription')
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.wishlists.index.col.product')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.wishlists.index.col.variant')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.wishlists.index.col.customer')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.wishlists.index.col.added')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.wishlists.index.col.actions')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {items.map((item) => {
                const label = item.productTitle ?? '—';
                const customer = item.customer?.email ?? item.customerId ?? '—';
                return (
                  <Tr key={item.id}>
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="block truncate font-medium">
                          {label}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {item.variantSku ?? item.variantId}
                        </span>
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="text-text-muted hidden px-3 py-4 font-mono text-sm sm:table-cell"
                    >
                      {item.variantSku ?? item.variantId}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      {customer}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatShortDate(item.createdAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <form method="post" className="inline">
                        <input type="hidden" name="intent" value="delete" />
                        <input type="hidden" name="id" value={item.id} />
                        <button
                          type="submit"
                          className="text-danger hover:text-danger/80"
                        >
                          {t('admin.wishlists.index.remove')}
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
