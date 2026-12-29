// app/ui/admin/orders-page.jsx
// /admin/orders and /admin/orders/:id (ports of
// app/routes/admin/orders/{index,$id}.jsx, same markup and classes): the order
// list with stats, search and status filter, and the order detail with line
// items, payment, addresses, shipments, returns, refunds, notes and status
// transitions.

import { OrderStatusBadge, ReturnStatusBadge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { AutoSubmitSelect } from '#/ui/admin/public/auto-submit-select.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import {
  scrollRegionProps,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { AdminSlotBlocks } from '#/ui/admin/slot-blocks.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { controlClassName } from '#/ui/public/form.jsx';
import { ShoppingBagIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/** @typedef {(key: string, vars?: Record<string, string | number>) => string} Translate */

/**
 * @param {import('remix/component').Handle<{
 *   rows: Array<{
 *     id: string,
 *     orderNumber: string,
 *     email: string,
 *     status: string,
 *     currency: string,
 *     totalCents: number,
 *     createdAt: string,
 *   }>,
 *   total: number,
 *   pendingCount: number,
 *   paidCount: number,
 *   fulfilledCount: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   status: string,
 *   search: string,
 * }>} handle `status` is `all` without a filter; `search` is the request's
 *   query string (kept by paging)
 */
export function AdminOrdersPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const {
      rows,
      total,
      pendingCount,
      paidCount,
      fulfilledCount,
      page,
      totalPages,
      q,
      status,
      search,
    } = handle.props;

    const statusOptions = [
      { value: '', label: t('admin.orders.index.statusAll') },
      { value: 'pending', label: t('admin.orders.status.pending') },
      { value: 'paid', label: t('admin.orders.status.paid') },
      { value: 'fulfilled', label: t('admin.orders.status.fulfilled') },
      { value: 'cancelled', label: t('admin.orders.status.cancelled') },
      { value: 'refunded', label: t('admin.orders.status.refunded') },
    ];

    const hasFilter = Boolean(q) || status !== 'all';

    return (
      <div>
        <PageHeader
          title={t('admin.orders.index.title')}
          subtitle={t('admin.orders.index.subtitle')}
        />

        <div className="mb-6 grid gap-3 sm:grid-cols-4">
          <Stat label={t('admin.orders.index.stat.total')} value={total} />
          <Stat
            label={t('admin.orders.index.stat.pending')}
            value={pendingCount}
          />
          <Stat label={t('admin.orders.index.stat.paid')} value={paidCount} />
          <Stat
            label={t('admin.orders.index.stat.fulfilled')}
            value={fulfilledCount}
          />
        </div>

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <div className="flex w-full flex-col gap-3 sm:max-w-xl sm:flex-row sm:items-center">
            <SearchField
              defaultValue={q}
              placeholder={t('admin.orders.index.searchPlaceholder')}
              formClassName="w-full flex-1"
              hiddenFields={status !== 'all' ? { status } : {}}
            />
            {/* Picking a status submits the filter form below, which keeps
                the search and resets the page (React: setSearchParams). */}
            <AutoSubmitSelect
              name="status"
              form="order-status-filter"
              value={status === 'all' ? '' : status}
              options={statusOptions}
              className={controlClassName('pr-8', 'sm:w-44')}
              ariaLabel={t('admin.orders.index.col.status')}
            />
            <form id="order-status-filter" method="get" hidden>
              {q ? <input type="hidden" name="q" value={q} /> : null}
            </form>
          </div>
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.orders.index.resultsOne', { count: total })
                : t('admin.orders.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            icon={ShoppingBagIcon}
            title={t('admin.orders.index.emptyTitle')}
            description={
              hasFilter
                ? t('admin.orders.index.emptyDescriptionSearch')
                : t('admin.orders.index.emptyDescription')
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.orders.index.col.order')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.orders.index.col.customer')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.orders.index.col.status')}
                </Th>
                <Th sticky className="px-3 py-3.5 text-right">
                  {t('admin.orders.index.col.total')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.orders.index.col.created')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.orders.index.col.view')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {rows.map((row) => {
                const href = `/admin/orders/${row.id}`;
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
                        <span className="group-hover:text-accent block truncate font-mono font-medium transition-colors">
                          {row.orderNumber}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate text-xs font-normal sm:hidden">
                          {row.email}
                        </span>
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 whitespace-normal sm:table-cell"
                    >
                      <span className="block truncate">{row.email}</span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <OrderStatusBadge status={row.status} />
                    </Td>
                    <Td sticky className="px-3 py-4 text-right tabular-nums">
                      {formatPrice(row.totalCents, row.currency)}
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
                        {t('admin.orders.index.view')}
                        <span className="sr-only">, {row.orderNumber}</span>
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

// ---------------------------------------------------------------------------
// Order detail
// ---------------------------------------------------------------------------

/**
 * Localized shipment status label with OrderStatusBadge-style fallback.
 *
 * @param {Translate} t
 * @param {string} status
 */
function shipmentStatusLabel(t, status) {
  const key = `admin.shipments.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/**
 * Localized return resolution label with fallback to the raw enum value.
 *
 * @param {Translate} t
 * @param {string} resolution
 */
function returnResolutionLabel(t, resolution) {
  const key = `admin.returns.resolution.${resolution}`;
  const label = t(key);
  return label === key ? resolution : label;
}

/** @typedef {{ labelKey: string, status: string, danger?: boolean }} StatusTransition */

/** @type {Record<string, StatusTransition[]>} */
const STATUS_TRANSITIONS = {
  pending: [{ labelKey: 'admin.orders.detail.markAsPaid', status: 'paid' }],
  pending_payment: [
    { labelKey: 'admin.orders.detail.confirmPayment', status: 'paid' },
    {
      labelKey: 'admin.orders.detail.cancelOrder',
      status: 'cancelled',
      danger: true,
    },
  ],
  confirmed: [
    { labelKey: 'admin.orders.detail.markAsFulfilled', status: 'fulfilled' },
    {
      labelKey: 'admin.orders.detail.cancelOrder',
      status: 'cancelled',
      danger: true,
    },
  ],
  paid: [
    { labelKey: 'admin.orders.detail.markAsFulfilled', status: 'fulfilled' },
    {
      labelKey: 'admin.orders.detail.cancelOrder',
      status: 'cancelled',
      danger: true,
    },
  ],
  fulfilled: [
    {
      labelKey: 'admin.orders.detail.cancelOrder',
      status: 'cancelled',
      danger: true,
    },
    { labelKey: 'admin.orders.detail.markRefunded', status: 'refunded' },
  ],
  cancelled: [],
  refunded: [],
};

const CONTROL = controlClassName();

/**
 * A stored address (JSON), one line per part.
 *
 * @param {import('remix/component').Handle<{
 *   json: string | null | undefined,
 *   label?: string,
 * }>} handle
 */
function AddressDisplay(handle) {
  return () => {
    const t = getT(handle);
    const { json, label } = handle.props;
    if (!json) return null;
    let addr;
    try {
      addr = JSON.parse(json);
    } catch {
      return (
        <p className="text-text-muted text-sm">
          {t('admin.orders.detail.invalidJson', { label: label ?? '' })}
        </p>
      );
    }

    const lines = [
      addr.name,
      addr.company,
      addr.line1,
      addr.line2,
      [addr.city, addr.state, addr.postalCode].filter(Boolean).join(', '),
      addr.country,
      addr.phone,
    ].filter(Boolean);

    return (
      <div>
        {label && (
          <p className="text-text-muted mb-1 text-xs font-semibold tracking-wide uppercase">
            {label}
          </p>
        )}
        <address className="text-text text-sm not-italic">
          {lines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </address>
      </div>
    );
  };
}

/**
 * A one-button form that posts `intent` with `returnId` (and `resolution`).
 *
 * @param {import('remix/component').Handle<{
 *   intent: string,
 *   returnId: string,
 *   resolution?: string,
 *   variant: 'primary' | 'secondary' | 'danger',
 *   label: string,
 * }>} handle
 */
function ReturnActionForm(handle) {
  return () => {
    const { intent, returnId, resolution, variant, label } = handle.props;
    return (
      <form method="post" className="inline">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="returnId" value={returnId} />
        {resolution ? (
          <input type="hidden" name="resolution" value={resolution} />
        ) : null}
        <Button type="submit" variant={variant}>
          {label}
        </Button>
      </form>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   order: Record<string, any>,
 *   slotBlocks: { pluginId: string, component: Function }[],
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle `order` from `loadOrderAdminDetailData`
 */
export function AdminOrderPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { order, slotBlocks, actionData } = handle.props;

    const transitions = STATUS_TRANSITIONS[order.status] ?? [];
    const canCancel = transitions.some(({ status }) => status === 'cancelled');
    const createdDate = new Date(order.createdAt).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const shippableLines = order.lines.filter(
      (l) => l.fulfilledQuantity < l.quantity - l.returnedQuantity
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.orders.detail.breadcrumb'),
                  href: '/admin/orders',
                },
                { label: order.orderNumber },
              ]}
            />
          }
          title={t('admin.orders.detail.title', { number: order.orderNumber })}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.status} />
              <span>
                {t('admin.orders.detail.placed', { date: createdDate })}
              </span>
            </span>
          }
          actions={
            <>
              <a
                href={`/admin/orders/${order.id}/documents`}
                className="border-border bg-surface text-text hover:bg-surface-2 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm transition"
                data-rmx-document=""
              >
                {t('admin.orders.detail.downloadInvoice')}
              </a>
              {transitions.map((transition) => (
                <form method="post" key={transition.status}>
                  <input type="hidden" name="intent" value="update-status" />
                  <input
                    type="hidden"
                    name="status"
                    value={transition.status}
                  />
                  <PendingButton
                    variant={transition.danger ? 'danger' : 'primary'}
                  >
                    {t(transition.labelKey)}
                  </PendingButton>
                </form>
              ))}
            </>
          }
        />

        <AdminSlotBlocks blocks={slotBlocks} slotProps={{ order }} />

        <SuccessAlert
          message={actionData?.ok ? t('admin.orders.detail.saved') : null}
        />
        <ErrorAlert message={actionData?.error} />
        {canCancel && (
          <p className="text-text-muted mb-6 max-w-2xl text-sm">
            {t('admin.orders.detail.cancelNote')}
          </p>
        )}

        <div className="space-y-12">
          <FormSection
            title={t('admin.orders.detail.lineItems')}
            description={t('admin.orders.detail.lineItemsDesc')}
          >
            <div
              {...scrollRegionProps(t('admin.orders.detail.lineItems'))}
              className="overflow-x-auto"
            >
              <table className="divide-border min-w-full divide-y">
                <thead className="bg-surface-2/50">
                  <tr>
                    <Th>{t('admin.orders.detail.col.item')}</Th>
                    <Th>{t('admin.orders.detail.col.sku')}</Th>
                    <Th className="text-center">
                      {t('admin.orders.detail.col.qty')}
                    </Th>
                    <Th className="text-center">
                      {t('admin.orders.detail.col.fulfilled')}
                    </Th>
                    <Th className="text-center">
                      {t('admin.orders.detail.col.returned')}
                    </Th>
                    <Th className="text-right">
                      {t('admin.orders.detail.col.unitPrice')}
                    </Th>
                    <Th className="text-right">
                      {t('admin.orders.detail.col.total')}
                    </Th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {order.lines.map((line) => (
                    <tr key={line.id}>
                      <Td className="text-text">{line.title}</Td>
                      <Td className="font-mono text-xs tabular-nums">
                        {line.sku ?? '—'}
                      </Td>
                      <Td className="text-text text-center tabular-nums">
                        {line.quantity}
                      </Td>
                      <Td className="text-text text-center tabular-nums">
                        {line.fulfilledQuantity}
                      </Td>
                      <Td className="text-text text-center tabular-nums">
                        {line.returnedQuantity}
                      </Td>
                      <Td className="text-text text-right tabular-nums">
                        {formatPrice(line.priceCents, order.currency)}
                      </Td>
                      <Td className="text-text text-right font-medium tabular-nums">
                        {formatPrice(line.totalCents, order.currency)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-border border-t">
                  <tr>
                    <Td colSpan={6} className="text-right">
                      {t('admin.orders.detail.subtotal')}
                    </Td>
                    <Td className="text-text text-right tabular-nums">
                      {formatPrice(order.subtotalCents, order.currency)}
                    </Td>
                  </tr>
                  {order.shippingCents > 0 && (
                    <tr>
                      <Td colSpan={6} className="text-right">
                        {t('admin.orders.detail.shipping')}
                      </Td>
                      <Td className="text-text text-right tabular-nums">
                        {formatPrice(order.shippingCents, order.currency)}
                      </Td>
                    </tr>
                  )}
                  {order.taxCents > 0 && (
                    <tr>
                      <Td colSpan={6} className="text-right">
                        {t('admin.orders.detail.tax')}
                      </Td>
                      <Td className="text-text text-right tabular-nums">
                        {formatPrice(order.taxCents, order.currency)}
                      </Td>
                    </tr>
                  )}
                  {order.discountCents > 0 && (
                    <tr>
                      <Td colSpan={6} className="text-right">
                        {t('admin.orders.detail.discount')}
                      </Td>
                      <Td className="text-success text-right tabular-nums">
                        -{formatPrice(order.discountCents, order.currency)}
                      </Td>
                    </tr>
                  )}
                  <tr className="border-border border-t">
                    <Td
                      colSpan={6}
                      className="text-text text-right font-semibold"
                    >
                      {t('admin.orders.detail.total')}
                    </Td>
                    <Td className="text-text text-right font-semibold tabular-nums">
                      {formatPrice(order.totalCents, order.currency)}
                    </Td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.payment')}
            description={t('admin.orders.detail.paymentDesc')}
          >
            <dl className="max-w-2xl space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">
                  {t('admin.orders.detail.provider')}
                </dt>
                <dd className="text-text font-medium">
                  {order.paymentProvider ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">
                  {t('admin.orders.detail.intentId')}
                </dt>
                <dd className="text-text max-w-[180px] truncate font-mono text-xs">
                  {order.paymentIntentId ?? '—'}
                </dd>
              </div>
              {order.couponCode && (
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">
                    {t('admin.orders.detail.coupon')}
                  </dt>
                  <dd className="text-text font-mono text-xs">
                    {order.couponCode}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">
                  {t('admin.orders.detail.currency')}
                </dt>
                <dd className="text-text font-medium">{order.currency}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">
                  {t('admin.orders.detail.customer')}
                </dt>
                <dd className="text-text text-right">
                  {order.customer?.name
                    ? `${order.customer.name} (${order.email})`
                    : order.email}
                </dd>
              </div>
            </dl>
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.shippingAddress')}
            description={t('admin.orders.detail.shippingAddressDesc')}
          >
            <AddressDisplay json={order.shippingAddressJson} />
            {order.billingAddressJson && (
              <div className="mt-4">
                <AddressDisplay
                  json={order.billingAddressJson}
                  label={t('admin.orders.detail.billing')}
                />
              </div>
            )}
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.shipments')}
            description={t('admin.orders.detail.shipmentsDesc')}
          >
            {order.shipments.length > 0 && (
              <div
                {...scrollRegionProps(t('admin.orders.detail.shipments'))}
                className="mb-4 overflow-x-auto"
              >
                <table className="divide-border min-w-full divide-y text-sm">
                  <thead className="bg-surface-2/50">
                    <tr>
                      <Th>{t('admin.orders.detail.col.status')}</Th>
                      <Th>{t('admin.orders.detail.col.carrier')}</Th>
                      <Th>{t('admin.orders.detail.col.tracking')}</Th>
                      <Th>{t('admin.orders.detail.col.shippedAt')}</Th>
                      <Th>{t('admin.orders.detail.col.documents')}</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {order.shipments.map((s) => (
                      <tr key={s.id}>
                        <Td className="text-text">
                          {shipmentStatusLabel(t, s.status)}
                        </Td>
                        <Td className="text-text">{s.carrier ?? '—'}</Td>
                        <Td>
                          {s.trackingUrl ? (
                            <a
                              href={s.trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-accent font-mono text-xs hover:underline"
                            >
                              {s.trackingNumber ?? s.trackingUrl}
                            </a>
                          ) : (
                            <span className="font-mono text-xs">
                              {s.trackingNumber ?? '—'}
                            </span>
                          )}
                        </Td>
                        <Td className="tabular-nums">
                          {formatShortDate(s.shippedAt)}
                        </Td>
                        <Td>
                          <a
                            href={`/admin/shipments/${s.id}/documents`}
                            className="text-accent text-xs font-medium hover:underline"
                            data-rmx-document=""
                          >
                            {t('admin.orders.detail.packingSlip')}
                          </a>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <form method="post" className="space-y-3">
              <input type="hidden" name="intent" value="add-shipment" />
              {shippableLines.length > 0 && (
                <div className="space-y-2">
                  <p className="text-text-muted text-xs font-medium">
                    {t('admin.orders.detail.shipQuantities')}
                  </p>
                  {shippableLines.map((line) => {
                    const remaining =
                      line.quantity -
                      line.fulfilledQuantity -
                      line.returnedQuantity;
                    return (
                      <div
                        key={line.id}
                        className="flex items-center gap-3 text-sm"
                      >
                        <span className="text-text flex-1">{line.title}</span>
                        <input
                          type="number"
                          name={`ship-qty-${line.id}`}
                          aria-label={line.title}
                          min={0}
                          max={remaining}
                          defaultValue={remaining}
                          className={controlClassName('w-20')}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-text text-sm font-medium">
                {t('admin.orders.detail.addShipment')}
              </p>
              <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
                <div>
                  <label
                    className="text-text-muted mb-1 block text-xs"
                    htmlFor="order-carrier"
                  >
                    {t('admin.orders.detail.carrier')}
                  </label>
                  <input
                    id="order-carrier"
                    type="text"
                    name="carrier"
                    placeholder={t('admin.orders.detail.carrierPlaceholder')}
                    className={CONTROL}
                  />
                </div>
                <div>
                  <label
                    className="text-text-muted mb-1 block text-xs"
                    htmlFor="order-tracking-number"
                  >
                    {t('admin.orders.detail.trackingNumber')}
                  </label>
                  <input
                    id="order-tracking-number"
                    type="text"
                    name="trackingNumber"
                    placeholder={t(
                      'admin.orders.detail.trackingNumberPlaceholder'
                    )}
                    className={CONTROL}
                  />
                </div>
                <div>
                  <label
                    className="text-text-muted mb-1 block text-xs"
                    htmlFor="order-tracking-url"
                  >
                    {t('admin.orders.detail.trackingUrl')}
                  </label>
                  <input
                    id="order-tracking-url"
                    type="url"
                    name="trackingUrl"
                    placeholder={t(
                      'admin.orders.detail.trackingUrlPlaceholder'
                    )}
                    className={CONTROL}
                  />
                </div>
              </div>
              <PendingButton>
                {t('admin.orders.detail.markShipped')}
              </PendingButton>
            </form>
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.returns')}
            description={t('admin.orders.detail.returnsDesc')}
          >
            {order.returns.length > 0 ? (
              <div className="space-y-4">
                {order.returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="border-border rounded-md border p-4"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-text-muted font-mono text-xs">
                        {ret.id.slice(-8)}
                      </span>
                      <span className="flex items-center gap-2 text-sm">
                        <ReturnStatusBadge status={ret.status} />
                        {ret.resolution ? (
                          <span className="text-text-muted">
                            ({returnResolutionLabel(t, ret.resolution)})
                          </span>
                        ) : null}
                      </span>
                    </div>
                    {ret.reason && (
                      <p className="text-text-muted mb-2 text-sm">
                        {ret.reason}
                      </p>
                    )}
                    <ul className="text-text mb-3 text-sm">
                      {ret.lines.map((l) => (
                        <li key={l.id}>
                          {l.title} × {l.quantity}
                          {l.restocked
                            ? ` ${t('admin.orders.detail.restocked')}`
                            : ''}
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {ret.status === 'requested' && (
                        <ReturnActionForm
                          intent="approve-return"
                          returnId={ret.id}
                          resolution="refund"
                          variant="primary"
                          label={t('admin.orders.detail.approveRefund')}
                        />
                      )}
                      {(ret.status === 'requested' ||
                        ret.status === 'approved') && (
                        <ReturnActionForm
                          intent="cancel-return"
                          returnId={ret.id}
                          variant="secondary"
                          label={t('common.cancel')}
                        />
                      )}
                      {ret.status === 'approved' && (
                        <ReturnActionForm
                          intent="receive-return"
                          returnId={ret.id}
                          variant="primary"
                          label={t('admin.orders.detail.markReceived')}
                        />
                      )}
                      {ret.status === 'received' && (
                        <>
                          <ReturnActionForm
                            intent="complete-return"
                            returnId={ret.id}
                            resolution="refund"
                            variant="danger"
                            label={t('admin.orders.detail.issueRefund')}
                          />
                          <ReturnActionForm
                            intent="complete-return"
                            returnId={ret.id}
                            resolution="store_credit"
                            variant="primary"
                            label={t('admin.orders.detail.issueStoreCredit')}
                          />
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-text-muted text-sm">
                {t('admin.orders.detail.noReturns')}
              </p>
            )}
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.refunds')}
            description={t('admin.orders.detail.refundsDesc')}
          >
            {order.refunds.length > 0 && (
              <div
                {...scrollRegionProps(t('admin.orders.detail.refunds'))}
                className="mb-4 overflow-x-auto"
              >
                <table className="divide-border min-w-full divide-y text-sm">
                  <thead className="bg-surface-2/50">
                    <tr>
                      <Th>{t('admin.orders.detail.col.amount')}</Th>
                      <Th>{t('admin.orders.detail.col.reason')}</Th>
                      <Th>{t('admin.orders.detail.col.status')}</Th>
                      <Th>{t('admin.orders.detail.col.date')}</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {order.refunds.map((r) => (
                      <tr key={r.id}>
                        <Td className="text-text font-medium tabular-nums">
                          {formatPrice(r.amountCents, order.currency)}
                        </Td>
                        <Td className="text-text">{r.reason ?? '—'}</Td>
                        <Td className="text-text capitalize">{r.status}</Td>
                        <Td className="tabular-nums">
                          {formatShortDate(r.createdAt)}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <form method="post" className="space-y-3">
              <input type="hidden" name="intent" value="add-refund" />
              <p className="text-text text-sm font-medium">
                {t('admin.orders.detail.issueRefundHeading')}
              </p>
              <p className="text-text-muted max-w-2xl text-sm">
                {order.refundableCents > 0
                  ? t('admin.orders.detail.refundable', {
                      amount: formatPrice(
                        order.refundableCents,
                        order.currency
                      ),
                    })
                  : t('admin.orders.detail.nothingRefundable')}{' '}
                {order.refundableCents > 0 &&
                  (!order.paymentIntentId ||
                    order.paymentProvider === 'manual') &&
                  t('admin.orders.detail.refundRecordOnly')}
              </p>
              <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
                <div>
                  <label
                    className="text-text-muted mb-1 block text-xs"
                    htmlFor="order-amount-cents"
                  >
                    {t('admin.orders.detail.amountCents')}
                  </label>
                  <input
                    id="order-amount-cents"
                    type="number"
                    name="amountCents"
                    min={1}
                    max={order.refundableCents || undefined}
                    placeholder={t(
                      'admin.orders.detail.amountCentsPlaceholder'
                    )}
                    className={CONTROL}
                  />
                </div>
                <div>
                  <label
                    className="text-text-muted mb-1 block text-xs"
                    htmlFor="order-reason"
                  >
                    {t('admin.orders.detail.reason')}
                  </label>
                  <input
                    id="order-reason"
                    type="text"
                    name="reason"
                    placeholder={t('admin.orders.detail.reasonPlaceholder')}
                    className={CONTROL}
                  />
                </div>
              </div>
              <PendingButton variant="danger">
                {t('admin.orders.detail.createRefund')}
              </PendingButton>
            </form>
          </FormSection>

          <FormSection
            title={t('admin.orders.detail.notes')}
            description={t('admin.orders.detail.notesDesc')}
            last
          >
            {order.notes && (
              <p className="text-text mb-4 text-sm whitespace-pre-wrap">
                {order.notes}
              </p>
            )}
            <form method="post" className="max-w-2xl space-y-3">
              <input type="hidden" name="intent" value="update-notes" />
              <textarea
                name="notes"
                aria-label={t('admin.orders.detail.notes')}
                defaultValue={order.notes ?? ''}
                rows={4}
                placeholder={t('admin.orders.detail.notesPlaceholder')}
                className={CONTROL}
              />
              <PendingButton>
                {t('admin.orders.detail.saveNotes')}
              </PendingButton>
            </form>
          </FormSection>
        </div>
      </div>
    );
  };
}
