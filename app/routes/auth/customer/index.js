// Every method under /account/auth/* — the customer Better Auth API
// (e.g. /account/auth/sign-in/email, /account/auth/get-session).

import { createController } from 'remix/router';

import { customerAuthHandler } from '#/libs/auth/customer/index.server';
import { rateLimitMiddleware } from '#/libs/rate-limit.server';

import { routes } from '#/routes';

export default createController(routes.auth.customer, {
  middleware: [rateLimitMiddleware('auth')],
  actions: { index: customerAuthHandler },
});
