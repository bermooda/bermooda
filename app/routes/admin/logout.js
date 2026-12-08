// /admin/logout: signs out of the admin Better Auth instance (GET from the
// user menu link, or POST) and goes to sign-in.

import { createController } from 'remix/router';

import logger from '#/utils/logger.server.js';
import { adminAuth } from '#/libs/auth/admin/index.server.js';
import { redirectWithCookies } from '#/libs/auth/admin/pages.server.js';

import { routes } from '#/routes.js';

/**
 * Signs out and redirects to `/admin/login`, clearing the session cookies
 * Better Auth expires.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function signOut(context) {
  let authResponse = new Response(null);
  try {
    authResponse = await adminAuth.api.signOut({
      headers: context.request.headers,
      asResponse: true,
    });
  } catch (error) {
    logger.error(error, 'Admin logout error');
  }
  return redirectWithCookies('/admin/login', authResponse);
}

export default createController(routes.admin.logout, {
  actions: { index: signOut, action: signOut },
});
