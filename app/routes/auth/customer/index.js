// Every method under /account/auth/* — the customer Better Auth API
// (e.g. /account/auth/sign-in/email, /account/auth/get-session).

import { createController } from 'remix/router';

import { customerAuthHandler } from '#/libs/auth/customer/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';

import { routes } from '#/routes.js';

export default createController(routes.auth.customer, {
  middleware: [rateLimitMiddleware('auth')],
  actions: { index: customerAuthHandler },
});
