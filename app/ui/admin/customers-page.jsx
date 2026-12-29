// app/ui/admin/customers-page.jsx
// /admin/customers, /admin/customers/new and /admin/customers/:id (ports of
// app/routes/admin/customers/{index,$id}.jsx and
// app/components/admin/customer-editor.jsx, same markup and classes).

import { CUSTOMER_INTENT_PERMISSIONS, getAccess } from '#/ui/admin/access.js';
import { Badge, OrderStatusBadge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { ConfirmButton } from '#/ui/admin/public/confirm-button.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { AdminSlotBlocks } from '#/ui/admin/slot-blocks.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import { Button, buttonClassName } from '#/ui/public/button.jsx';
import { cx } from '#/ui/public/cx.js';
import { Field, Input } from '#/ui/public/form.jsx';
import { UserGroupIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   rows: Array<{
 *     id: string,
 *     email: string,
 *     name: string | null,
 *     phone: string | null,
 *     orderCount: number,
 *     createdAt: string,
 *   }>,
 *   total: number,
 *   withOrdersCount: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminCustomersPage(handle) {
  return () => {
    const t = getT(handle);
    const { rows, total, withOrdersCount, page, totalPages, q, search } =
      handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.customers.index.title')}
          subtitle={t('admin.customers.index.subtitle')}
          actions={
            <NewLink
              href="/admin/customers/new"
              label={t('admin.customers.index.newButton')}
            />
          }
        />

        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          <Stat label={t('admin.customers.index.stat.total')} value={total} />
          <Stat
            label={t('admin.customers.index.stat.withOrders')}
            value={withOrdersCount}
          />
        </div>

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.customers.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.customers.index.resultsOne', { count: total })
                : t('admin.customers.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            icon={UserGroupIcon}
            title={t('admin.customers.index.emptyTitle')}
            description={
              q
                ? t('admin.customers.index.emptyDescriptionSearch')
                : t('admin.customers.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/customers/new"
                  label={t('admin.customers.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.customers.index.col.customer')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.customers.index.col.phone')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.customers.index.col.orders')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.customers.index.col.joined')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.customers.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {rows.map((row) => {
                const label = row.name || row.email;
                const href = `/admin/customers/${row.id}`;
                return (
                  <Tr
                    key={row.id}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {label}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {row.name ? row.email : row.id.slice(0, 8)}
                        </span>
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="text-text hidden px-3 py-4 sm:table-cell"
                    >
                      {row.phone ?? '—'}
                    </Td>
                    <Td sticky className="px-3 py-4 tabular-nums">
                      {row.orderCount}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatShortDate(row.createdAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.customers.index.edit')}
                        <span className="sr-only">, {label}</span>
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

/**
 * @param {import('remix/component').Handle<{
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewCustomerPage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.customers.new.breadcrumb'),
                  href: '/admin/customers',
                },
                { label: t('admin.customers.new.title') },
              ]}
            />
          }
          title={t('admin.customers.new.title')}
          subtitle={t('admin.customers.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="customer-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.customers.new.cardTitle')}
              description={t('admin.customers.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-4"
                  label={t('admin.customers.new.email')}
                  htmlFor="customer-email"
                >
                  <Input
                    id="customer-email"
                    type="email"
                    name="email"
                    required
                    placeholder={t('admin.customers.new.emailPlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.new.name')}
                  htmlFor="customer-name"
                >
                  <Input
                    id="customer-name"
                    type="text"
                    name="name"
                    placeholder={t('admin.customers.new.namePlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.new.phone')}
                  htmlFor="customer-phone"
                >
                  <Input
                    id="customer-phone"
                    type="tel"
                    name="phone"
                    placeholder={t('admin.customers.new.phonePlaceholder')}
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/customers"
          form="customer-editor-form"
          submitLabel={t('admin.customers.new.createButton')}
        />
      </div>
    );
  };
}

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';

/**
 * A one-button form posting `intent` (and `addressId`).
 *
 * @param {import('remix/component').Handle<{
 *   intent: string,
 *   addressId?: string,
 *   documentLoad?: boolean,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `documentLoad`: submit as a document request (a download)
 */
function IntentForm(handle) {
  return () => {
    const { intent, addressId, documentLoad = false, children } = handle.props;
    return (
      <form method="post" data-rmx-document={documentLoad ? '' : undefined}>
        <input type="hidden" name="intent" value={intent} />
        {addressId ? (
          <input type="hidden" name="addressId" value={addressId} />
        ) : null}
        {children}
      </form>
    );
  };
}

/**
 * @typedef {object} CustomerDetail
 * @property {string} id
 * @property {string} email
 * @property {string | null} name
 * @property {string | null} phone
 * @property {string | null} preferredLocale
 * @property {string} createdAt
 * @property {Array<{
 *   id: string, firstName: string, lastName: string, company: string | null,
 *   line1: string, line2: string | null, city: string, state: string | null,
 *   postalCode: string | null, country: string, phone: string | null,
 *   isDefault: boolean,
 * }>} addresses
 * @property {Array<{
 *   id: string, orderNumber: string, status: string, currency: string,
 *   totalCents: number, createdAt: string,
 * }>} orders
 * @property {{ analytics: boolean, marketing: boolean }} consent
 * @property {string | Date | null} erasedAt
 */

/**
 * @param {import('remix/component').Handle<{
 *   customer: CustomerDetail,
 *   storeCredit: {
 *     currency: string,
 *     balanceCents: number,
 *     entries: Array<{
 *       id: string, amountCents: number, balanceAfterCents: number,
 *       reason: string | null, referenceType: string | null,
 *       createdAt: string,
 *     }>,
 *   },
 *   slotBlocks: { pluginId: string, component: Function }[],
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle
 */
export function AdminCustomerPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { customer, storeCredit, slotBlocks, actionData } = handle.props;
    const { can } = getAccess(handle);
    /** @param {string} intent */
    const allows = (intent) => can(CUSTOMER_INTENT_PERMISSIONS[intent]);

    const joinedDate = new Date(customer.createdAt).toLocaleDateString(
      'en-US',
      { month: 'long', day: 'numeric', year: 'numeric' }
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.customers.detail.breadcrumb'),
                  href: '/admin/customers',
                },
                { label: customer.name || customer.email },
              ]}
            />
          }
          title={customer.name ?? customer.email}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              {customer.name ? <span>{customer.email}</span> : null}
              <span>
                {t('admin.customers.detail.joined', { date: joinedDate })}
              </span>
            </span>
          }
        />

        <AdminSlotBlocks blocks={slotBlocks} slotProps={{ customer }} />

        <SuccessAlert
          message={actionData?.ok ? t('admin.customers.detail.saved') : null}
        />
        <ErrorAlert message={actionData?.error} />

        <div className="space-y-12">
          <FormSection
            title={t('admin.customers.detail.detailsTitle')}
            description={t('admin.customers.detail.detailsDescription')}
          >
            <form method="post">
              <input type="hidden" name="intent" value="update-customer" />

              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.detail.name')}
                  htmlFor="customer-name"
                >
                  <Input
                    id="customer-name"
                    type="text"
                    name="name"
                    defaultValue={customer.name ?? ''}
                    placeholder={t('admin.customers.detail.namePlaceholder')}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.detail.phone')}
                  htmlFor="customer-phone"
                >
                  <Input
                    id="customer-phone"
                    type="tel"
                    name="phone"
                    defaultValue={customer.phone ?? ''}
                    placeholder={t('admin.customers.detail.phonePlaceholder')}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.detail.preferredLocale')}
                  htmlFor="customer-locale"
                >
                  <Input
                    id="customer-locale"
                    type="text"
                    name="preferredLocale"
                    defaultValue={customer.preferredLocale ?? ''}
                    placeholder={t(
                      'admin.customers.detail.preferredLocalePlaceholder'
                    )}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.customers.detail.emailReadonly')}
                >
                  <p className="bg-surface-2 border-border text-text-muted rounded-md border px-3 py-1.5 text-sm">
                    {customer.email}
                  </p>
                </Field>
              </div>

              <div className="mt-6 flex justify-end">
                <PendingButton>
                  {t('admin.customers.detail.saveChanges')}
                </PendingButton>
              </div>
            </form>
          </FormSection>

          <FormSection
            title={t('admin.customers.detail.addressesTitle', {
              count: customer.addresses.length,
            })}
            description={t('admin.customers.detail.addressesDescription')}
          >
            {customer.addresses.length === 0 ? (
              <p className="text-text-muted text-sm">
                {t('admin.customers.detail.noAddresses')}
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {customer.addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className={cx(
                      'relative rounded-lg border p-4',
                      addr.isDefault
                        ? 'border-accent bg-accent/5'
                        : 'border-border bg-surface-2'
                    )}
                  >
                    {addr.isDefault ? (
                      <Badge tone="accent" className="absolute top-3 right-3">
                        {t('admin.customers.detail.defaultBadge')}
                      </Badge>
                    ) : null}

                    <address className="text-text text-sm not-italic">
                      <p className="font-medium">
                        {addr.firstName} {addr.lastName}
                      </p>
                      {addr.company ? (
                        <p className="text-text-muted">{addr.company}</p>
                      ) : null}
                      <p>{addr.line1}</p>
                      {addr.line2 ? <p>{addr.line2}</p> : null}
                      <p>
                        {[addr.city, addr.state, addr.postalCode]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      <p>{addr.country}</p>
                      {addr.phone ? (
                        <p className="text-text-muted mt-1">{addr.phone}</p>
                      ) : null}
                    </address>

                    <div className="mt-3 flex gap-2">
                      {!addr.isDefault ? (
                        <IntentForm
                          intent="set-default-address"
                          addressId={addr.id}
                        >
                          <Button type="submit" variant="secondary">
                            {t('admin.customers.detail.setDefault')}
                          </Button>
                        </IntentForm>
                      ) : null}
                      <IntentForm intent="delete-address" addressId={addr.id}>
                        <ConfirmButton
                          message={t(
                            'admin.customers.detail.confirmDeleteAddress'
                          )}
                          className={buttonClassName('danger')}
                        >
                          {t('admin.customers.detail.delete')}
                        </ConfirmButton>
                      </IntentForm>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FormSection>

          <FormSection
            title={t('admin.customers.detail.storeCreditTitle')}
            description={t('admin.customers.detail.storeCreditDescription')}
          >
            <div className="border-border bg-surface-2 mb-6 rounded-lg border p-4">
              <p className="text-text-muted text-sm">
                {t('admin.customers.detail.currentBalance')}
              </p>
              <p className="text-text text-2xl font-semibold tabular-nums">
                {formatPrice(storeCredit.balanceCents, storeCredit.currency)}
              </p>
            </div>

            {!customer.erasedAt && allows('issue-store-credit') ? (
              <form
                method="post"
                className="mb-6 grid max-w-2xl gap-4 sm:grid-cols-[1fr_2fr_auto]"
              >
                <input type="hidden" name="intent" value="issue-store-credit" />
                <Field
                  label={t('admin.customers.detail.amountCents')}
                  htmlFor="credit-amount"
                >
                  <Input
                    id="credit-amount"
                    type="number"
                    name="amountCents"
                    min="1"
                    step="1"
                    placeholder={t('admin.customers.detail.amountPlaceholder')}
                    required
                  />
                </Field>
                <Field
                  label={t('admin.customers.detail.reason')}
                  htmlFor="credit-reason"
                >
                  <Input
                    id="credit-reason"
                    type="text"
                    name="reason"
                    placeholder={t('admin.customers.detail.reasonPlaceholder')}
                  />
                </Field>
                <div className="flex items-end">
                  <PendingButton>
                    {t('admin.customers.detail.issueCredit')}
                  </PendingButton>
                </div>
              </form>
            ) : null}

            {storeCredit.entries.length === 0 ? (
              <p className="text-text-muted text-sm">
                {t('admin.customers.detail.noLedger')}
              </p>
            ) : (
              <Table scrollLabel={t('admin.customers.detail.storeCreditTitle')}>
                <THead>
                  <tr>
                    <Th>{t('admin.customers.detail.col.date')}</Th>
                    <Th>{t('admin.customers.detail.col.reason')}</Th>
                    <Th className="text-right">
                      {t('admin.customers.detail.col.amount')}
                    </Th>
                    <Th className="text-right">
                      {t('admin.customers.detail.col.balance')}
                    </Th>
                  </tr>
                </THead>
                <TBody>
                  {storeCredit.entries.map((entry) => (
                    <tr key={entry.id}>
                      <Td>{formatShortDate(entry.createdAt)}</Td>
                      <Td>
                        {entry.reason ??
                          entry.referenceType ??
                          t('admin.customers.detail.adjustment')}
                      </Td>
                      <Td
                        className={cx(
                          'text-right font-medium tabular-nums',
                          entry.amountCents >= 0
                            ? 'text-success'
                            : 'text-danger'
                        )}
                      >
                        {entry.amountCents >= 0 ? '+' : ''}
                        {formatPrice(entry.amountCents, storeCredit.currency)}
                      </Td>
                      <Td className="text-text text-right tabular-nums">
                        {formatPrice(
                          entry.balanceAfterCents,
                          storeCredit.currency
                        )}
                      </Td>
                    </tr>
                  ))}
                </TBody>
              </Table>
            )}
          </FormSection>

          <FormSection
            title={t('admin.customers.detail.gdprTitle')}
            description={t('admin.customers.detail.gdprDescription')}
          >
            {customer.erasedAt ? (
              <p className="text-warn text-sm">
                {t('admin.customers.detail.erased', {
                  date: new Date(customer.erasedAt).toLocaleString('en'),
                })}
              </p>
            ) : (
              <div className="space-y-4">
                <form
                  method="post"
                  className="flex flex-wrap items-center gap-4"
                >
                  <input type="hidden" name="intent" value="update-consent" />
                  <label className="text-text flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="analytics"
                      defaultChecked={customer.consent.analytics}
                      className={CHECKBOX_CLASS}
                    />
                    {t('admin.customers.detail.analyticsConsent')}
                  </label>
                  <label className="text-text flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="marketing"
                      defaultChecked={customer.consent.marketing}
                      className={CHECKBOX_CLASS}
                    />
                    {t('admin.customers.detail.marketingConsent')}
                  </label>
                  <Button type="submit" variant="primary">
                    {t('admin.customers.detail.saveConsent')}
                  </Button>
                </form>

                <div className="border-border flex flex-wrap gap-3 border-t pt-4">
                  {allows('export-data') ? (
                    <IntentForm intent="export-data" documentLoad>
                      <Button type="submit" variant="secondary">
                        {t('admin.customers.detail.exportData')}
                      </Button>
                    </IntentForm>
                  ) : null}
                  {allows('erase-customer') ? (
                    <IntentForm intent="erase-customer">
                      <ConfirmButton
                        message={t('admin.customers.detail.confirmErase')}
                        className={buttonClassName('danger')}
                      >
                        {t('admin.customers.detail.eraseData')}
                      </ConfirmButton>
                    </IntentForm>
                  ) : null}
                </div>
              </div>
            )}
          </FormSection>

          <FormSection
            title={t('admin.customers.detail.orderHistoryTitle')}
            description={t('admin.customers.detail.orderHistoryDescription')}
            last
          >
            {customer.orders.length === 0 ? (
              <p className="text-text-muted text-sm">
                {t('admin.customers.detail.noOrders')}
              </p>
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>{t('admin.customers.detail.col.order')}</Th>
                    <Th>{t('admin.customers.detail.col.status')}</Th>
                    <Th className="text-right">
                      {t('admin.customers.detail.col.total')}
                    </Th>
                    <Th>{t('admin.customers.detail.col.date')}</Th>
                  </tr>
                </THead>
                <TBody>
                  {customer.orders.map((order) => {
                    const href = `/admin/orders/${order.id}`;
                    return (
                      <tr key={order.id}>
                        <Td>
                          <a
                            href={href}
                            className="text-accent font-mono text-sm font-medium hover:underline"
                          >
                            {order.orderNumber}
                          </a>
                        </Td>
                        <Td>
                          <OrderStatusBadge status={order.status} />
                        </Td>
                        <Td className="text-text text-right tabular-nums">
                          {formatPrice(order.totalCents, order.currency)}
                        </Td>
                        <Td>{formatShortDate(order.createdAt)}</Td>
                      </tr>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </FormSection>
        </div>
      </div>
    );
  };
}
