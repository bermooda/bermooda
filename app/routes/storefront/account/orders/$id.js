// account/orders/$id: the theme's `AccountOrderDetailPage`

import { createController } from 'remix/router';

import { loadAccountOrderPage } from '#/core/storefront/account.server';

import { routes } from '#/routes';
import { middleware } from '#/routes/storefront/account/_layout';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('AccountOrderDetailPage', {
  load: loadAccountOrderPage,
  title: 'Order Detail',
  account: true,
});

export default createController(routes.storefront.account.orders.$id, {
  middleware,
  actions: { show: page.get },
});
