// account/orders: the theme's `AccountOrdersPage`

import { createController } from 'remix/router';

import { loadAccountOrdersPage } from '#/core/storefront/account.server';

import { routes } from '#/routes';
import { middleware } from '#/routes/storefront/account/_layout';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('AccountOrdersPage', {
  load: loadAccountOrdersPage,
  title: 'My Orders',
  account: true,
});

export default createController(routes.storefront.account.orders, {
  middleware,
  actions: { index: page.get },
});
