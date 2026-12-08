// /account/logout: sign the customer out (GET or POST), then go home

import { createController } from 'remix/router';

import { signOutCustomer } from '#/core/storefront/account-auth.server.js';

import { routes } from '#/routes.js';

/** @param {import('remix/router').RequestContext} context */
function signOut({ request }) {
  return signOutCustomer({ request });
}

export default createController(routes.storefront.account.logout, {
  actions: { index: signOut, action: signOut },
});
