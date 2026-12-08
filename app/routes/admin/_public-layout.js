// The public admin pages (sign-in, onboarding, password reset, 2FA,
// sign-out): `middleware` loads the admin locale (no session required),
// `controllers` pairs each route map node with its handler module
// (app/router.js maps them).

import { routes } from '#/routes.js';
import forgotPassword from '#/routes/admin/forgot-password.js';
import adminEntry from '#/routes/admin/index.js';
import login from '#/routes/admin/login.js';
import logout from '#/routes/admin/logout.js';
import resetPassword from '#/routes/admin/reset-password.js';
import verify2fa from '#/routes/admin/verify-2fa.js';
import { adminPublicMiddleware } from '#/ui/admin/page.server.jsx';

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
