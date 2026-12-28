// app/ui/admin/quotes-page.jsx
// /admin/quotes, /admin/quotes/new and /admin/quotes/:id (ports of
// app/routes/admin/quotes/{index,$id}.jsx and
// app/components/admin/quote-editor.jsx, same markup and classes): B2B
// quotes, marking a draft as sent, and the new quote form.

import { getAccess } from '#/ui/admin/access.js';
import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { DocumentTextIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/** @typedef {(key: string, vars?: Record<string, string | number>) => string} Translate */

/**
 * @param {string} status
 * @param {Translate} t
 */
function quoteStatusLabel(status, t) {
  const key = `admin.quotes.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/**
 * @param {string} status
 * @returns {'success' | 'neutral' | 'accent' | 'warn' | 'danger'}
 */
function quoteStatusTone(status) {
  switch (status) {
    case 'accepted':
      return 'success';
    case 'sent':
      return 'accent';
    case 'expired':
      return 'warn';
    case 'cancelled':
      return 'danger';
    case 'draft':
    default:
      return 'neutral';
  }
}

/**
 * @param {import('remix/component').Handle<{
 *   quotes: Array<{
 *     id: string,
 *     quoteNumber: string,
 *     status: string,
 *     formattedTotal: string,
 *     lineCount?: number,
 *     company?: { name: string } | null,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminQuotesPage(handle) {
  return () => {
    const t = getT(handle);
    const { canOpen } = getAccess(handle);
    const { quotes, total, page, totalPages, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.quotes.index.title')}
          subtitle={t('admin.quotes.index.subtitle')}
          actions={
            <div className="flex items-center gap-3">
              {canOpen('/admin/companies') ? (
                <a
                  href="/admin/companies"
                  className="text-text-muted hover:text-text text-sm font-medium"
                >
                  {t('admin.quotes.index.companiesLink')}
                </a>
              ) : null}
              <NewLink
                href="/admin/quotes/new"
                label={t('admin.quotes.index.newButton')}
              />
            </div>
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.quotes.index.resultsOne', { count: total })
                : t('admin.quotes.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {quotes.length === 0 ? (
          <EmptyState
            icon={DocumentTextIcon}
            title={t('admin.quotes.index.emptyTitle')}
            description={t('admin.quotes.index.emptyDescription')}
            action={
              <NewLink
                variant="empty"
                href="/admin/quotes/new"
                label={t('admin.quotes.index.newButton')}
              />
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.quotes.index.col.quote')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.quotes.index.col.company')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.quotes.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.quotes.index.col.total')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.quotes.index.col.actions')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {quotes.map((quote) => {
                const href = `/admin/quotes/${quote.id}`;
                return (
                  <Tr
                    key={quote.id}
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
                        <span className="group-hover:text-accent block truncate font-mono font-medium transition-colors">
                          {quote.quoteNumber}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate text-xs font-normal sm:hidden">
                          {quote.company?.name ?? '—'}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="hidden px-3 py-4 sm:table-cell">
                      {quote.company?.name ?? '—'}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge tone={quoteStatusTone(quote.status)}>
                        {quoteStatusLabel(quote.status, t)}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      <span className="block">{quote.formattedTotal}</span>
                      <span className="text-text-muted text-xs">
                        {t('admin.quotes.index.linesCount', {
                          count: quote.lineCount ?? 0,
                        })}
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      {/* Clicks on its button and link do not open the row
                          (`#/ui/public/entry`). */}
                      <div className="flex flex-wrap items-center justify-end gap-3">
                        {quote.status === 'draft' ? (
                          <form method="post" className="inline">
                            <input
                              type="hidden"
                              name="intent"
                              value="send-quote"
                            />
                            <input
                              type="hidden"
                              name="quoteId"
                              value={quote.id}
                            />
                            <button
                              type="submit"
                              className="text-accent hover:text-accent-hover"
                            >
                              {t('admin.quotes.index.markSent')}
                              <span className="sr-only">
                                , {quote.quoteNumber}
                              </span>
                            </button>
                          </form>
                        ) : null}
                        <a
                          href={href}
                          className="text-accent hover:text-accent-hover"
                        >
                          {t('admin.quotes.index.view')}
                          <span className="sr-only">, {quote.quoteNumber}</span>
                        </a>
                      </div>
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

/**
 * @param {import('remix/component').Handle<{
 *   quote: {
 *     id: string,
 *     quoteNumber: string,
 *     status: string,
 *     currency: string,
 *     formattedTotal: string,
 *     company?: { name: string } | null,
 *     lines?: Array<{
 *       id: string,
 *       variantId: string,
 *       quantity: number,
 *       priceCents: number,
 *       titleSnapshot?: string | null,
 *       variant?: { sku?: string | null, productTitle?: string | null } | null,
 *     }>,
 *   },
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminQuotePage(handle) {
  return () => {
    const t = getT(handle);
    const { quote, actionData } = handle.props;
    const isDraft = quote.status === 'draft';
    const lines = quote.lines ?? [];

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.quotes.detail.breadcrumb'),
                  href: '/admin/quotes',
                },
                { label: quote.quoteNumber },
              ]}
            />
          }
          title={quote.quoteNumber}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone={isDraft ? 'neutral' : 'success'}>
                {quoteStatusLabel(quote.status, t)}
              </Badge>
              <span>
                {quote.company?.name ??
                  t('admin.quotes.detail.companyFallback')}{' '}
                · {quote.formattedTotal}
              </span>
            </span>
          }
          actions={
            isDraft ? (
              <form method="post">
                <input type="hidden" name="intent" value="send-quote" />
                <PendingButton>
                  {t('admin.quotes.detail.markSent')}
                </PendingButton>
              </form>
            ) : null
          }
        />

        <ErrorAlert message={actionData?.error} />

        <div className="space-y-12">
          <FormSection title={t('admin.quotes.detail.summary')}>
            <dl className="grid max-w-2xl gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-text-muted">
                  {t('admin.quotes.detail.company')}
                </dt>
                <dd className="text-text font-medium">
                  {quote.company?.name ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">
                  {t('admin.quotes.detail.currency')}
                </dt>
                <dd className="text-text font-medium">{quote.currency}</dd>
              </div>
              <div>
                <dt className="text-text-muted">
                  {t('admin.quotes.detail.total')}
                </dt>
                <dd className="text-text font-medium tabular-nums">
                  {quote.formattedTotal}
                </dd>
              </div>
            </dl>
          </FormSection>

          <FormSection title={t('admin.quotes.detail.lineItems')} last>
            {lines.length === 0 ? (
              <p className="text-text-muted text-sm">
                {t('admin.quotes.detail.noLineItems')}
              </p>
            ) : (
              <ul className="divide-border max-w-2xl divide-y text-sm">
                {lines.map((line) => (
                  <li
                    key={line.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-text font-medium">
                        {line.titleSnapshot ??
                          line.variant?.productTitle ??
                          line.variantId}
                      </p>
                      <p className="text-text-muted text-xs">
                        {line.variant?.sku ? `${line.variant.sku} · ` : ''}
                        {t('admin.quotes.detail.qty', {
                          quantity: line.quantity,
                        })}
                      </p>
                    </div>
                    <span className="text-text font-mono text-xs tabular-nums">
                      {line.priceCents}¢
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </FormSection>
        </div>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   companies: Array<{ id: string, name: string }>,
 *   variants: Array<{
 *     id: string,
 *     sku?: string | null,
 *     product?: { title?: string | null } | null,
 *   }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewQuotePage(handle) {
  return () => {
    const t = getT(handle);
    const { companies, variants, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.quotes.new.breadcrumb'),
                  href: '/admin/quotes',
                },
                { label: t('admin.quotes.new.title') },
              ]}
            />
          }
          title={t('admin.quotes.new.title')}
          subtitle={t('admin.quotes.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="quote-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.quotes.new.cardTitle')}
              description={t('admin.quotes.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.quotes.new.company')}
                  htmlFor="quote-company"
                >
                  <Select id="quote-company" name="companyId" required>
                    <option value="">
                      {t('admin.quotes.new.selectCompany')}
                    </option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.quotes.new.lineItem')}
                  htmlFor="quote-variant"
                >
                  <Select id="quote-variant" name="variantId" required>
                    <option value="">
                      {t('admin.quotes.new.selectVariant')}
                    </option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.sku ?? v.id} —{' '}
                        {v.product?.title ??
                          t('admin.quotes.new.productFallback')}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-2"
                  label={t('admin.quotes.new.quantity')}
                  htmlFor="quote-qty"
                >
                  <Input
                    id="quote-qty"
                    name="quantity"
                    type="number"
                    min="1"
                    defaultValue="1"
                  />
                </Field>
                <Field
                  className="sm:col-span-2"
                  label={t('admin.quotes.new.price')}
                  htmlFor="quote-price"
                >
                  <Input
                    id="quote-price"
                    name="priceCents"
                    type="number"
                    min="0"
                    defaultValue="0"
                  />
                </Field>
                <Field
                  className="sm:col-span-2"
                  label={t('admin.quotes.new.currency')}
                  htmlFor="quote-currency"
                >
                  <Input
                    id="quote-currency"
                    name="currency"
                    defaultValue="USD"
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/quotes"
          form="quote-editor-form"
          submitLabel={t('admin.quotes.new.create')}
        />
      </div>
    );
  };
}
