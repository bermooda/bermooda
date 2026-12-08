// Every method under /admin/auth/* — the admin Better Auth API
// (e.g. /admin/auth/sign-in/email, /admin/auth/get-session).

import { createController } from 'remix/router';

import { adminAuthHandler } from '#/libs/auth/admin/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';

import { routes } from '#/routes.js';

export default createController(routes.auth.admin, {
  middleware: [rateLimitMiddleware('auth')],
  actions: { index: adminAuthHandler },
});
