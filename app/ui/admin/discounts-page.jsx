// app/ui/admin/discounts-page.jsx
// /admin/discounts, /admin/discounts/new and /admin/discounts/:id (ports of
// app/routes/admin/discounts/index.jsx and
// app/components/admin/discount-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { ConfirmButton } from '#/ui/admin/public/confirm-button.jsx';
import {
  DiscountTypeFields,
  DiscountTypeLabel,
} from '#/ui/admin/public/discount-type.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';
import { Field, Input } from '#/ui/public/form.jsx';
import {
  CheckIcon,
  TicketIcon,
  TrashIcon,
} from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {object} Discount
 * @property {string} id
 * @property {string} code
 * @property {string} type
 * @property {number} value
 * @property {string | null} [currency]
 * @property {number | null} [minSubtotalCents]
 * @property {number | null} [maxUsesCount]
 * @property {number} [usedCount]
 * @property {string | Date | null} [expiresAt]
 * @property {boolean} active
 * @property {string | Date} [updatedAt]
 */

/**
 * @param {Discount} discount
 * @param {(cents: number, currency?: string) => string} formatPrice
 */
function formatValue(discount, formatPrice) {
  const { type, value, currency } = discount;
  if (type === 'percent') return `${value}%`;
  if (!currency) return (value / 100).toFixed(2);
  return formatPrice(value, currency.toUpperCase());
}

/**
 * The row actions: toggle active, edit, delete (React: fetcher forms).
 *
 * @param {import('remix/component').Handle<{ discount: Discount }>} handle
 */
function DiscountActions(handle) {
  return () => {
    const t = getT(handle);
    const { discount } = handle.props;
    return (
      <div className="flex items-center justify-end gap-2">
        <form method="post">
          <input type="hidden" name="intent" value="toggle-active" />
          <input type="hidden" name="id" value={discount.id} />
          <button
            type="submit"
            title={
              discount.active
                ? t('admin.discounts.index.deactivate')
                : t('admin.discounts.index.activate')
            }
            className={cx(
              'rounded p-1 text-sm transition-colors disabled:opacity-50',
              discount.active
                ? 'text-success hover:text-danger'
                : 'text-text-muted hover:text-success'
            )}
          >
            <CheckIcon className="h-4 w-4" />
          </button>
        </form>

        <a
          href={`/admin/discounts/${discount.id}`}
          className="text-accent hover:text-accent-hover text-sm font-medium"
        >
          {t('admin.discounts.index.edit')}
          <span className="sr-only">, {discount.code}</span>
        </a>

        <form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={discount.id} />
          <ConfirmButton
            message={t('admin.discounts.index.confirmDelete', {
              code: discount.code,
            })}
            title={t('admin.discounts.index.delete')}
            className="text-text-muted hover:text-danger rounded p-1 disabled:opacity-50"
          >
            <TrashIcon className="h-4 w-4" />
          </ConfirmButton>
        </form>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   discounts: Discount[],
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 *   now: number,
 * }>} handle `search` is the request's query string (kept by paging);
 *   `now` decides which discounts show as expired
 */
export function AdminDiscountsPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { discounts, total, page, totalPages, q, search, now } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.discounts.index.title')}
          subtitle={t('admin.discounts.index.subtitle')}
          actions={
            <NewLink
              href="/admin/discounts/new"
              label={t('admin.discounts.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.discounts.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.discounts.index.resultsOne', { count: total })
                : t('admin.discounts.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {discounts.length === 0 ? (
          <EmptyState
            icon={TicketIcon}
            title={
              q
                ? t('admin.discounts.index.emptyTitleSearch')
                : t('admin.discounts.index.emptyTitle')
            }
            description={
              q
                ? t('admin.discounts.index.emptyDescriptionSearch')
                : t('admin.discounts.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/discounts/new"
                  label={t('admin.discounts.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.discounts.index.col.code')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.discounts.index.col.type')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.discounts.index.col.value')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.discounts.index.col.uses')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                  {t('admin.discounts.index.col.expires')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.discounts.index.col.status')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.discounts.index.col.actions')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {discounts.map((discount) => {
                const isExpired =
                  discount.expiresAt &&
                  new Date(discount.expiresAt).getTime() < now;
                return (
                  <Tr
                    key={discount.id}
                    role="link"
                    tabIndex={0}
                    data-href={`/admin/discounts/${discount.id}`}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-mono font-medium transition-colors">
                          {discount.code}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {discount.id.slice(0, 8)}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge
                        tone={
                          discount.type === 'percent' ? 'accent' : 'neutral'
                        }
                      >
                        {discount.type === 'percent'
                          ? t('admin.discounts.type.percent')
                          : discount.type === 'fixed'
                            ? t('admin.discounts.type.fixed')
                            : discount.type}
                      </Badge>
                    </Td>
                    <Td sticky className="px-3 py-4 tabular-nums">
                      {formatValue(discount, formatPrice)}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {discount.usedCount}
                      {discount.maxUsesCount != null
                        ? ` / ${discount.maxUsesCount}`
                        : ''}
                    </Td>
                    <Td
                      sticky
                      className={cx(
                        'hidden px-3 py-4 tabular-nums lg:table-cell',
                        isExpired ? 'text-danger' : 'text-text-muted'
                      )}
                    >
                      {formatShortDate(discount.expiresAt)}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge tone={discount.active ? 'success' : 'neutral'}>
                        {discount.active
                          ? t('admin.discounts.status.active')
                          : t('admin.discounts.status.inactive')}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <DiscountActions discount={discount} />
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
 * A date for an HTML date input (`YYYY-MM-DD`).
 *
 * @param {Date | string | null | undefined} dateVal
 */
function toDateInputValue(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * The discount editor of /admin/discounts/new and /admin/discounts/:id.
 *
 * @param {import('remix/component').Handle<{
 *   mode?: 'create' | 'edit',
 *   discount?: Partial<Discount>,
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle
 */
export function AdminDiscountEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const { mode = 'edit', discount = {}, actionData } = handle.props;
    const isCreate = mode === 'create';
    const type = discount.type === 'fixed' ? 'fixed' : 'percent';

    const displayTitle = isCreate
      ? t('admin.discounts.new.title')
      : discount.code ||
        t('admin.discounts.editor.fallbackTitle', {
          id: (discount.id ?? '').slice(0, 8),
        });

    const isActive = Boolean(discount.active);
    const updatedDate = discount.updatedAt
      ? new Date(discount.updatedAt).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

    const subtitle = isCreate ? (
      t('admin.discounts.new.subtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={isActive ? 'success' : 'neutral'}>
          {isActive
            ? t('admin.discounts.status.active')
            : t('admin.discounts.status.inactive')}
        </Badge>
        <Badge tone="accent">
          <DiscountTypeLabel
            type={type}
            percent={t('admin.discounts.type.percent')}
            fixed={t('admin.discounts.type.fixed')}
          />
        </Badge>
        {updatedDate ? (
          <span>
            {t('admin.discounts.editor.updated', { date: updatedDate })}
          </span>
        ) : null}
      </span>
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.discounts.index.title'),
                  href: '/admin/discounts',
                },
                { label: displayTitle },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
        />

        <SuccessAlert
          message={actionData?.ok ? t('admin.discounts.editor.saved') : null}
        />
        <ErrorAlert message={actionData?.error} />

        <form method="post" id="discount-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.discounts.editor.detailsTitle')}
              description={t('admin.discounts.editor.detailsDescription')}
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.discounts.new.code')}
                  htmlFor="discount-code"
                >
                  <Input
                    id="discount-code"
                    type="text"
                    name="code"
                    required
                    defaultValue={discount.code ?? ''}
                    placeholder={t('admin.discounts.new.codePlaceholder')}
                    className="uppercase"
                  />
                </Field>

                <DiscountTypeFields
                  type={type}
                  value={discount.value ?? ''}
                  currency={discount.currency ?? ''}
                  labels={{
                    type: t('admin.discounts.new.type'),
                    typePercent: t('admin.discounts.new.typePercent'),
                    typeFixed: t('admin.discounts.new.typeFixed'),
                    valuePercent: t('admin.discounts.new.valuePercent'),
                    valueCents: t('admin.discounts.new.valueCents'),
                    currency: t('admin.discounts.new.currency'),
                    currencyPlaceholder: t(
                      'admin.discounts.new.currencyPlaceholder'
                    ),
                  }}
                />

                {!isCreate ? (
                  <div className="col-span-full">
                    <label className="text-text flex cursor-pointer items-center gap-3 text-sm/6">
                      <input
                        type="checkbox"
                        name="active"
                        value="true"
                        defaultChecked={isActive}
                        className="border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded"
                      />
                      {t('admin.discounts.editor.activeLabel')}
                    </label>
                  </div>
                ) : null}
              </div>
            </FormSection>

            <FormSection
              title={t('admin.discounts.editor.limitsTitle')}
              description={t('admin.discounts.editor.limitsDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.discounts.new.minSubtotal')}
                  htmlFor="discount-min-subtotal"
                >
                  <Input
                    id="discount-min-subtotal"
                    type="number"
                    name="minSubtotalCents"
                    min="0"
                    defaultValue={discount.minSubtotalCents ?? ''}
                    placeholder={t(
                      'admin.discounts.new.minSubtotalPlaceholder'
                    )}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.discounts.new.maxUses')}
                  htmlFor="discount-max-uses"
                >
                  <Input
                    id="discount-max-uses"
                    type="number"
                    name="maxUsesCount"
                    min="1"
                    defaultValue={discount.maxUsesCount ?? ''}
                    placeholder={t('admin.discounts.new.maxUsesPlaceholder')}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.discounts.new.expiresAt')}
                  htmlFor="discount-expires"
                >
                  <Input
                    id="discount-expires"
                    type="date"
                    name="expiresAt"
                    defaultValue={toDateInputValue(discount.expiresAt)}
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/discounts"
          form="discount-editor-form"
          submitLabel={
            isCreate
              ? t('admin.discounts.new.create')
              : t('admin.discounts.edit.save')
          }
          start={
            isCreate ? null : (
              <form method="post">
                <input type="hidden" name="intent" value="delete" />
                <ConfirmButton
                  message={t('admin.discounts.editor.confirmDelete', {
                    code: discount.code ?? '',
                  })}
                  className="text-danger hover:text-danger/80 text-sm/6 font-semibold transition-colors"
                >
                  {t('admin.discounts.editor.delete')}
                </ConfirmButton>
              </form>
            )
          }
        />
      </div>
    );
  };
}
