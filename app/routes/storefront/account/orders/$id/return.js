// The return request form of an order, in the theme's `AccountLayout`

import { createController } from 'remix/router';

import {
  loadOrderReturnPage,
  orderReturnAction,
} from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { OrderReturnPage } from '#/ui/storefront/order-return-page.jsx';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage(OrderReturnPage, {
  load: loadOrderReturnPage,
  action: orderReturnAction,
  title: 'Request Return',
  account: true,
});

export default createController(routes.storefront.account.orders.$id.return, {
  middleware,
  actions: { index: page.get, action: page.post },
});
