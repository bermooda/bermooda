// app/ui/admin/dashboard-page.jsx
// /admin/dashboard: KPI tiles, the plugin blocks of `dashboard.widgets` and
// the recent orders (port of app/routes/admin/dashboard.jsx, same markup and
// classes).

import { getAccess } from '#/ui/admin/access.js';
import { OrderStatusBadge } from '#/ui/admin/badge.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { AdminSlotBlocks } from '#/ui/admin/slot-blocks.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { getFormatPrice, getT } from '#/ui/app-context.jsx';
import {
  ArchiveBoxXMarkIcon,
  BanknotesIcon,
  ExclamationTriangleIcon,
  ShoppingBagIcon,
} from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {object} RecentOrder
 * @property {string} id
 * @property {string} orderNumber
 * @property {string} status
 * @property {number} totalCents
 * @property {string} currency
 * @property {string | null} [email]
 * @property {{ email?: string } | null} [customer]
 * @property {string | Date} createdAt
 */

/**
 * @param {import('remix/component').Handle<{
 *   totalOrders: number,
 *   totalRevenueCents: number,
 *   otherRevenue?: { currency: string, totalCents: number }[],
 *   shopCurrency: string,
 *   abandonedCheckouts: number,
 *   lowStockCount: number,
 *   recentOrders: RecentOrder[],
 *   slotBlocks: { pluginId: string, component: Function }[],
 *   slotProps: Record<string, unknown>,
 * }>} handle
 */
export function AdminDashboardPage(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    const { canOpen } = getAccess(handle);
    const {
      totalOrders,
      totalRevenueCents,
      otherRevenue = [],
      shopCurrency,
      abandonedCheckouts,
      lowStockCount,
      recentOrders,
      slotBlocks,
      slotProps,
    } = handle.props;

    return (
      <div className="space-y-8">
        <PageHeader
          title={t('admin.dashboard.title')}
          subtitle={t('admin.dashboard.subtitle')}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            icon={ShoppingBagIcon}
            label={t('admin.dashboard.stat.totalOrders')}
            value={totalOrders.toLocaleString('en')}
          />
          <Stat
            icon={BanknotesIcon}
            label={t('admin.dashboard.stat.totalRevenue')}
            value={formatPrice(totalRevenueCents, shopCurrency)}
            hint={otherRevenue
              .map((row) => `+ ${formatPrice(row.totalCents, row.currency)}`)
              .join(' ')}
          />
          <Stat
            icon={ArchiveBoxXMarkIcon}
            label={t('admin.dashboard.stat.abandonedCheckouts')}
            value={abandonedCheckouts.toLocaleString('en')}
          />
          <Stat
            icon={ExclamationTriangleIcon}
            label={t('admin.dashboard.stat.lowStockItems')}
            value={lowStockCount.toLocaleString('en')}
          />
        </div>

        <AdminSlotBlocks blocks={slotBlocks} slotProps={slotProps} />

        {canOpen('/admin/orders') ? (
          <div>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-text text-base font-semibold">
                {t('admin.dashboard.recentOrders')}
              </h2>
              {recentOrders.length > 0 ? (
                <a
                  href="/admin/orders"
                  className="text-accent hover:text-accent-hover text-sm font-medium"
                >
                  {t('admin.dashboard.viewAllOrders')}
                </a>
              ) : null}
            </div>

            {recentOrders.length === 0 ? (
              <EmptyState
                icon={ShoppingBagIcon}
                title={t('admin.dashboard.emptyTitle')}
                description={t('admin.dashboard.emptyDescription')}
              />
            ) : (
              <Table variant="sticky" className="mt-2">
                <THead sticky>
                  <tr>
                    <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                      {t('admin.dashboard.col.order')}
                    </Th>
                    <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                      {t('admin.dashboard.col.customer')}
                    </Th>
                    <Th sticky className="px-3 py-3.5">
                      {t('admin.dashboard.col.status')}
                    </Th>
                    <Th sticky className="px-3 py-3.5 text-right">
                      {t('admin.dashboard.col.total')}
                    </Th>
                    <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                      {t('admin.dashboard.col.date')}
                    </Th>
                    <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                      <span className="sr-only">
                        {t('admin.dashboard.col.view')}
                      </span>
                    </Th>
                  </tr>
                </THead>
                <TBody sticky>
                  {recentOrders.map((order) => {
                    const customerLabel = order.customer?.email ?? order.email;
                    const href = `/admin/orders/${order.id}`;
                    return (
                      <Tr
                        key={order.id}
                        data-href={href}
                        className="group cursor-pointer"
                      >
                        <Td
                          sticky
                          className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                        >
                          <span className="block min-w-0">
                            <span className="group-hover:text-accent block truncate font-mono font-medium transition-colors">
                              {order.orderNumber}
                            </span>
                            <span className="text-text-muted mt-0.5 block truncate text-xs font-normal sm:hidden">
                              {customerLabel}
                            </span>
                          </span>
                        </Td>
                        <Td
                          sticky
                          className="hidden px-3 py-4 whitespace-normal sm:table-cell"
                        >
                          <span className="block truncate">
                            {customerLabel}
                          </span>
                        </Td>
                        <Td sticky className="px-3 py-4">
                          <OrderStatusBadge status={order.status} />
                        </Td>
                        <Td
                          sticky
                          className="px-3 py-4 text-right tabular-nums"
                        >
                          {formatPrice(order.totalCents, order.currency)}
                        </Td>
                        <Td
                          sticky
                          className="hidden px-3 py-4 tabular-nums md:table-cell"
                        >
                          {formatShortDate(order.createdAt)}
                        </Td>
                        <Td
                          sticky
                          className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                        >
                          <a
                            href={href}
                            className="text-accent hover:text-accent-hover"
                          >
                            {t('admin.dashboard.view')}
                            <span className="sr-only">
                              , {order.orderNumber}
                            </span>
                          </a>
                        </Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </div>
        ) : null}
      </div>
    );
  };
}
