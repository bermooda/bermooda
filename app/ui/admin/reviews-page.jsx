// app/ui/admin/reviews-page.jsx
// /admin/reviews: product reviews with status pills and moderation (port of
// app/routes/admin/reviews/index.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { FilterPills } from '#/ui/admin/filter-pills.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { StarIcon } from '#/ui/public/icons/outline-24.js';

/**
 * A moderation button in its own form (`intent` = approve, reject, delete).
 *
 * @param {import('remix/component').Handle<{
 *   id: string,
 *   intent: string,
 *   label: string,
 *   productTitle: string,
 *   className: string,
 * }>} handle
 */
function ModerationForm(handle) {
  return () => {
    const { id, intent, label, productTitle, className } = handle.props;
    return (
      <form method="post" className="inline">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="intent" value={intent} />
        <button type="submit" className={className}>
          {label}
          <span className="sr-only">, {productTitle}</span>
        </button>
      </form>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   reviews: Array<{
 *     id: string,
 *     productTitle: string,
 *     customerName: string,
 *     rating: number,
 *     verifiedPurchase?: boolean,
 *     body?: string | null,
 *     status: string,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   status: string,
 *   statusFilters: { value: string, href: string }[],
 *   pendingCount: number,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminReviewsPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      reviews,
      total,
      page,
      totalPages,
      status,
      statusFilters,
      pendingCount,
      search,
    } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.reviews.index.title')}
          subtitle={t('admin.reviews.index.subtitle')}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <ToolbarGroup>
            <FilterPills
              options={statusFilters.map((filter) => ({
                ...filter,
                label: t(`admin.reviews.index.tab.${filter.value}`, {
                  count: pendingCount,
                }),
              }))}
              value={status}
              ariaLabel={t('admin.reviews.index.col.status')}
            />
          </ToolbarGroup>
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.reviews.index.resultsOne', { count: total })
                : t('admin.reviews.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {reviews.length === 0 ? (
          <EmptyState
            icon={StarIcon}
            title={t('admin.reviews.index.emptyTitle')}
            description={t('admin.reviews.index.emptyDescription')}
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.reviews.index.col.product')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.reviews.index.col.customer')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.reviews.index.col.rating')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.reviews.index.col.review')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.reviews.index.col.actions')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {reviews.map((r) => (
                <Tr key={r.id}>
                  <Td
                    sticky
                    className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                  >
                    <span className="block min-w-0">
                      <span className="block truncate font-medium">
                        {r.productTitle}
                      </span>
                      <span className="text-text-muted mt-0.5 block truncate text-xs font-normal sm:hidden">
                        {r.customerName}
                      </span>
                    </span>
                  </Td>
                  <Td sticky className="hidden px-3 py-4 sm:table-cell">
                    {r.customerName}
                  </Td>
                  <Td sticky className="px-3 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-warn tabular-nums">
                        {'★'.repeat(r.rating)}
                      </span>
                      {r.verifiedPurchase ? (
                        <Badge tone="success">
                          {t('admin.reviews.index.verified')}
                        </Badge>
                      ) : null}
                    </div>
                  </Td>
                  <Td
                    sticky
                    className="text-text-muted hidden max-w-xs truncate px-3 py-4 whitespace-normal md:table-cell"
                  >
                    {r.body}
                  </Td>
                  <Td
                    sticky
                    className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                  >
                    <div className="flex flex-wrap justify-end gap-3">
                      {r.status === 'pending' ? (
                        <>
                          <ModerationForm
                            id={r.id}
                            intent="approve"
                            label={t('admin.reviews.index.approve')}
                            productTitle={r.productTitle}
                            className="text-success hover:text-success/80"
                          />
                          <ModerationForm
                            id={r.id}
                            intent="reject"
                            label={t('admin.reviews.index.reject')}
                            productTitle={r.productTitle}
                            className="text-warn hover:text-warn/80"
                          />
                        </>
                      ) : null}
                      <ModerationForm
                        id={r.id}
                        intent="delete"
                        label={t('admin.reviews.index.delete')}
                        productTitle={r.productTitle}
                        className="text-danger hover:text-danger/80"
                      />
                    </div>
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
