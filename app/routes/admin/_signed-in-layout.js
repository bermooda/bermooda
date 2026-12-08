// The signed-in admin pages on Remix (the successor of the React
// `_layout.jsx` route): `middleware` requires an admin session and loads the
// admin locale and the shell data; `controllers` pairs each route map node
// with its handler module (app/router.js maps them). The React layout still
// wraps the admin pages that have not moved.

import { routes } from '#/routes';
import security from '#/routes/admin/security';
import { adminMiddleware } from '#/ui/admin/page.server';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [adminMiddleware];

export const controllers = [[routes.admin.security, security]];
