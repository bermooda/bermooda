// app/ui/admin/price-lists-page.jsx
// /admin/price-lists, /admin/price-lists/new and /admin/price-lists/:id
// (ports of app/routes/admin/price-lists/{index,$id}.jsx and
// app/components/admin/price-list-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { BackLink, EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { CurrencyDollarIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   priceLists: Array<{
 *     id: string,
 *     name: string,
 *     currency: string,
 *     priority: number,
 *     customerGroup?: { name: string } | null,
 *     _count: { entries: number },
 *   }>,
 *   total: number,
 *   q: string,
 * }>} handle
 */
export function AdminPriceListsPage(handle) {
  return () => {
    const t = getT(handle);
    const { priceLists, total, q } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.priceLists.index.title')}
          subtitle={t('admin.priceLists.index.subtitle')}
          actions={
            <NewLink
              href="/admin/price-lists/new"
              label={t('admin.priceLists.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.priceLists.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.priceLists.index.resultsOne', { count: total })
                : t('admin.priceLists.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {priceLists.length === 0 ? (
          <EmptyState
            icon={CurrencyDollarIcon}
            title={
              q
                ? t('admin.priceLists.index.emptyTitleSearch')
                : t('admin.priceLists.index.emptyTitle')
            }
            description={
              q
                ? t('admin.priceLists.index.emptyDescriptionSearch')
                : t('admin.priceLists.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/price-lists/new"
                  label={t('admin.priceLists.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.priceLists.index.col.name')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.priceLists.index.col.currency')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.priceLists.index.col.group')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.priceLists.index.col.priority')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                  {t('admin.priceLists.index.col.entries')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.priceLists.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {priceLists.map((list) => {
                const href = `/admin/price-lists/${list.id}`;
                return (
                  <Tr
                    key={list.id}
                    role="link"
                    tabIndex={0}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="group-hover:text-accent block truncate font-medium transition-colors">
                        {list.name}
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge tone="neutral">{list.currency}</Badge>
                    </Td>
                    <Td sticky className="hidden px-3 py-4 sm:table-cell">
                      {list.customerGroup ? (
                        <Badge tone="accent">{list.customerGroup.name}</Badge>
                      ) : (
                        <span className="text-text-muted text-xs">—</span>
                      )}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {list.priority}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums lg:table-cell"
                    >
                      {list._count.entries}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.priceLists.index.edit')}
                        <span className="sr-only">, {list.name}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   groups: Array<{ id: string, name: string }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewPriceListPage(handle) {
  return () => {
    const t = getT(handle);
    const { groups, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.priceLists.index.title'),
                  href: '/admin/price-lists',
                },
                { label: t('admin.priceLists.new.breadcrumb') },
              ]}
            />
          }
          title={t('admin.priceLists.new.title')}
          subtitle={t('admin.priceLists.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="price-list-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.priceLists.new.cardTitle')}
              description={t('admin.priceLists.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.priceLists.new.name')}
                  htmlFor="price-list-name"
                >
                  <Input
                    id="price-list-name"
                    name="name"
                    required
                    placeholder={t('admin.priceLists.new.namePlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.priceLists.new.currency')}
                  htmlFor="price-list-currency"
                >
                  <Input
                    id="price-list-currency"
                    name="currency"
                    required
                    defaultValue="USD"
                    maxLength={3}
                    className="uppercase"
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.priceLists.new.customerGroup')}
                  htmlFor="price-list-group"
                >
                  <Select
                    id="price-list-group"
                    name="customerGroupId"
                    defaultValue=""
                  >
                    <option value="">
                      {t('admin.priceLists.new.allCustomers')}
                    </option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.priceLists.new.priority')}
                  htmlFor="price-list-priority"
                >
                  <Input
                    id="price-list-priority"
                    name="priority"
                    type="number"
                    defaultValue="0"
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/price-lists"
          form="price-list-editor-form"
          submitLabel={t('admin.priceLists.new.create')}
        />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   priceList: {
 *     id: string,
 *     name: string,
 *     currency: string,
 *     priority: number,
 *     customerGroup?: { name: string } | null,
 *     _count: { entries: number },
 *     entries?: Array<{
 *       id: string,
 *       variantId: string,
 *       priceCents: number,
 *       minQuantity: number,
 *       variant?: { sku?: string | null, product?: { title?: string } | null } | null,
 *     }>,
 *   },
 *   variants: Array<{ id: string, sku?: string | null, title: string | null }>,
 *   actionData?: { ok?: boolean, message?: string, error?: string },
 * }>} handle
 */
export function AdminPriceListPage(handle) {
  return () => {
    const t = getT(handle);
    const { priceList, variants, actionData } = handle.props;
    const entries = priceList.entries ?? [];

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.priceLists.index.title'),
                  href: '/admin/price-lists',
                },
                { label: priceList.name },
              ]}
            />
          }
          title={priceList.name}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{priceList.currency}</Badge>
              {priceList.customerGroup ? (
                <Badge tone="accent">{priceList.customerGroup.name}</Badge>
              ) : null}
              <span>
                {t('admin.priceLists.detail.subtitle', {
                  priority: priceList.priority,
                  count: priceList._count.entries,
                })}
              </span>
            </span>
          }
        />

        <ErrorAlert message={actionData?.error} />
        {actionData?.ok ? <SuccessAlert message={actionData.message} /> : null}

        <div className="space-y-12">
          <FormSection
            title={t('admin.priceLists.detail.entriesTitle')}
            description={t('admin.priceLists.detail.entriesDescription')}
            last
          >
            {entries.length === 0 ? (
              <p className="text-text-muted mb-6 text-sm">
                {t('admin.priceLists.detail.noEntries')}
              </p>
            ) : (
              <ul className="divide-border border-border mb-6 divide-y rounded-lg border text-sm">
                {entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <p className="text-text font-medium">
                        {entry.variant?.sku || entry.variantId}
                      </p>
                      <p className="text-text-muted text-xs">
                        {entry.variant?.product?.title ??
                          t('admin.priceLists.detail.productFallback')}{' '}
                        ·{' '}
                        {t('admin.priceLists.detail.minQtyMeta', {
                          count: entry.minQuantity,
                        })}
                      </p>
                    </div>
                    <span className="text-text font-mono text-xs tabular-nums">
                      {entry.priceCents}¢
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <form
              method="post"
              className="flex max-w-2xl flex-wrap items-end gap-3"
            >
              <input type="hidden" name="intent" value="add-entry" />
              <Field
                label={t('admin.priceLists.detail.variant')}
                htmlFor="entry-variant"
                className="min-w-0 flex-1"
              >
                <Select id="entry-variant" name="variantId" required>
                  {variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.sku || variant.id}
                      {variant.title ? ` — ${variant.title}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={t('admin.priceLists.detail.priceCents')}
                htmlFor="entry-price"
              >
                <Input
                  id="entry-price"
                  name="priceCents"
                  type="number"
                  min="1"
                  required
                  placeholder={t('admin.priceLists.detail.pricePlaceholder')}
                  className="w-32"
                />
              </Field>
              <Field
                label={t('admin.priceLists.detail.minQty')}
                htmlFor="entry-min-qty"
              >
                <Input
                  id="entry-min-qty"
                  name="minQuantity"
                  type="number"
                  min="1"
                  defaultValue="1"
                  className="w-24"
                />
              </Field>
              <PendingButton disabled={variants.length === 0}>
                {t('admin.priceLists.detail.addEntry')}
              </PendingButton>
            </form>
          </FormSection>
        </div>

        <BackLink
          href="/admin/price-lists"
          label={t('admin.priceLists.detail.backToList')}
        />
      </div>
    );
  };
}
