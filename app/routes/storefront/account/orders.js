// account/orders: the theme's `AccountOrdersPage`

import { createController } from 'remix/router';

import { loadAccountOrdersPage } from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('AccountOrdersPage', {
  load: loadAccountOrdersPage,
  title: 'My Orders',
  account: true,
});

export default createController(routes.storefront.account.orders, {
  middleware,
  actions: { index: page.get },
});
