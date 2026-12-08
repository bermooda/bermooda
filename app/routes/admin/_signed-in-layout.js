// The signed-in admin pages on Remix (the successor of the React
// `_layout.jsx` route): `middleware` requires an admin session and loads the
// admin locale and the shell data; `controllers` pairs each route map node
// with its handler module (app/router.js maps them). The React layout still
// wraps the admin pages that have not moved.

import { routes } from '#/routes';
import auditLog from '#/routes/admin/audit-log';
import backInStock from '#/routes/admin/back-in-stock/index';
import dashboard from '#/routes/admin/dashboard';
import reportsExport from '#/routes/admin/reports/export';
import reports from '#/routes/admin/reports/index';
import reportsSchedulesNew from '#/routes/admin/reports/schedules/new';
import reviews from '#/routes/admin/reviews/index';
import security from '#/routes/admin/security';
import wishlists from '#/routes/admin/wishlists/index';
import { adminMiddleware } from '#/ui/admin/page.server';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [adminMiddleware];

export const controllers = [
  [routes.admin.security, security],
  [routes.admin.dashboard, dashboard],
  [routes.admin.auditLog, auditLog],
  [routes.admin.reports, reports],
  [routes.admin.reports.export, reportsExport],
  [routes.admin.reports.schedules.new, reportsSchedulesNew],
  [routes.admin.reviews, reviews],
  [routes.admin.backInStock, backInStock],
  [routes.admin.wishlists, wishlists],
];
