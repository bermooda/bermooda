// app/ui/admin/gift-cards-page.jsx
// /admin/gift-cards and /admin/gift-cards/new (ports of
// app/routes/admin/gift-cards/index.jsx and
// app/components/admin/gift-card-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { GiftCardAmountFields } from '#/ui/admin/public/gift-card-amount.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { GiftIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {string} status
 * @param {(key: string) => string} t
 */
function giftCardStatusLabel(status, t) {
  const key = `admin.giftCards.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/**
 * @param {import('remix/component').Handle<{
 *   giftCards: Array<{
 *     id: string,
 *     code: string,
 *     balanceCents: number,
 *     currency: string,
 *     status: string,
 *     customer?: { email: string } | null,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminGiftCardsPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { giftCards, total, page, totalPages, q, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.giftCards.index.title')}
          subtitle={t('admin.giftCards.index.subtitle')}
          actions={
            <NewLink
              href="/admin/gift-cards/new"
              label={t('admin.giftCards.index.issueButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.giftCards.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.giftCards.index.resultsOne', { count: total })
                : t('admin.giftCards.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {giftCards.length === 0 ? (
          <EmptyState
            icon={GiftIcon}
            title={
              q
                ? t('admin.giftCards.index.emptyTitleSearch')
                : t('admin.giftCards.index.emptyTitle')
            }
            description={
              q
                ? t('admin.giftCards.index.emptyDescriptionSearch')
                : t('admin.giftCards.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/gift-cards/new"
                  label={t('admin.giftCards.index.issueButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.giftCards.index.col.code')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.giftCards.index.col.balance')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.giftCards.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.giftCards.index.col.customer')}
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {giftCards.map((card) => (
                <Tr key={card.id}>
                  <Td
                    sticky
                    className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                  >
                    <span className="block min-w-0">
                      <span className="block truncate font-mono font-medium">
                        {card.code}
                      </span>
                      <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                        {card.id.slice(0, 8)}
                      </span>
                    </span>
                  </Td>
                  <Td sticky className="px-3 py-4 tabular-nums">
                    {formatPrice(card.balanceCents, card.currency)}
                  </Td>
                  <Td sticky className="px-3 py-4">
                    <Badge
                      tone={card.status === 'active' ? 'success' : 'neutral'}
                    >
                      {giftCardStatusLabel(card.status, t)}
                    </Badge>
                  </Td>
                  <Td
                    sticky
                    className="text-text-muted hidden px-3 py-4 sm:table-cell"
                  >
                    {card.customer?.email ?? '—'}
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

/**
 * @param {import('remix/component').Handle<{
 *   currencies: string[],
 *   defaultCurrency: string,
 *   steps: Record<string, string>,
 *   actionData?: { error?: string },
 * }>} handle `steps`: the balance input step of each currency
 */
export function AdminNewGiftCardPage(handle) {
  return () => {
    const t = getT(handle);
    const { currencies, defaultCurrency, steps, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.giftCards.new.breadcrumb'),
                  href: '/admin/gift-cards',
                },
                { label: t('admin.giftCards.new.title') },
              ]}
            />
          }
          title={t('admin.giftCards.new.title')}
          subtitle={t('admin.giftCards.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="gift-card-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.giftCards.new.cardTitle')}
              description={t('admin.giftCards.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-2"
                  label={t('admin.giftCards.new.code')}
                  htmlFor="gift-card-code"
                >
                  <Input
                    id="gift-card-code"
                    name="code"
                    placeholder={t('admin.giftCards.new.codePlaceholder')}
                    className="font-mono"
                  />
                </Field>
                <GiftCardAmountFields
                  currencies={currencies}
                  defaultCurrency={defaultCurrency}
                  steps={steps}
                  labels={{
                    balance: t('admin.giftCards.new.balance'),
                    balancePlaceholder: t(
                      'admin.giftCards.new.balancePlaceholder'
                    ),
                    currency: t('admin.giftCards.new.currency'),
                  }}
                />
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/gift-cards"
          form="gift-card-editor-form"
          submitLabel={t('admin.giftCards.new.issue')}
        />
      </div>
    );
  };
}
