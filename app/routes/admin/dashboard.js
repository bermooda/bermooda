// /admin/dashboard: KPI tiles, recent orders and the plugin blocks of the
// `dashboard.widgets` slot.

import { createController } from 'remix/router';

import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server';
import { loadAdminDashboardData } from '#/core/reporting/index.server';
import {
  DEFAULT_CURRENCY,
  SETTING_KEYS,
  get as getSetting,
} from '#/core/settings/index.server';

import { routes } from '#/routes';
import { AdminDashboardPage } from '#/ui/admin/dashboard-page';
import { renderAdminPage } from '#/ui/admin/page.server';

export default createController(routes.admin.dashboard, {
  actions: {
    async index(context) {
      const [dashboard, shopCurrency] = await Promise.all([
        loadAdminDashboardData(),
        getSetting(SETTING_KEYS.DEFAULT_CURRENCY),
      ]);
      const {
        totalOrders,
        totalRevenueCents,
        abandonedCheckouts,
        lowStockCount,
        recentOrders,
      } = dashboard;
      const slotProps = {
        totalOrders,
        totalRevenueCents,
        abandonedCheckouts,
        lowStockCount,
        recentOrders,
      };
      const slotBlocks = await getAdminSlotBlockComponents(
        'dashboard.widgets',
        slotProps
      );

      return renderAdminPage(
        context,
        AdminDashboardPage,
        {
          ...dashboard,
          shopCurrency: shopCurrency ?? DEFAULT_CURRENCY,
          slotBlocks,
          slotProps,
        },
        { title: 'Admin Dashboard', description: 'Admin dashboard overview' }
      );
    },
  },
});
