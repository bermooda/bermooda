// account/addresses: the theme's `AccountAddressesPage`

import { createController } from 'remix/router';

import {
  loadAccountAddressesPage,
  accountAddressesAction,
} from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('AccountAddressesPage', {
  load: loadAccountAddressesPage,
  action: accountAddressesAction,
  title: 'My Addresses',
  account: true,
});

export default createController(routes.storefront.account.addresses, {
  middleware,
  actions: { index: page.get, action: page.post },
});
