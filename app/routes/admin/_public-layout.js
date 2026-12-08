// The public admin pages (sign-in, onboarding, password reset, 2FA,
// sign-out): `middleware` loads the admin locale (no session required),
// `controllers` pairs each route map node with its handler module
// (app/router.js maps them).

import { routes } from '#/routes';
import forgotPassword from '#/routes/admin/forgot-password';
import adminEntry from '#/routes/admin/index';
import login from '#/routes/admin/login';
import logout from '#/routes/admin/logout';
import resetPassword from '#/routes/admin/reset-password';
import verify2fa from '#/routes/admin/verify-2fa';
import { adminPublicMiddleware } from '#/ui/admin/page.server';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [adminPublicMiddleware];

export const controllers = [
  [routes.admin, adminEntry],
  [routes.admin.login, login],
  [routes.admin.forgotPassword, forgotPassword],
  [routes.admin.resetPassword, resetPassword],
  [routes.admin.verify2fa, verify2fa],
  [routes.admin.logout, logout],
];
