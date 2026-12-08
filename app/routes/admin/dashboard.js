// /admin/dashboard: KPI tiles, recent orders and the plugin blocks of the
// `dashboard.widgets` slot.

import { createController } from 'remix/router';

import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server.js';
import { loadAdminDashboardData } from '#/core/reporting/index.server.js';
import {
  DEFAULT_CURRENCY,
  SETTING_KEYS,
  get as getSetting,
} from '#/core/settings/index.server.js';

import { routes } from '#/routes.js';
import { AdminDashboardPage } from '#/ui/admin/dashboard-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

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
