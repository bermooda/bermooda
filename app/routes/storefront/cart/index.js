// cart/index: the theme's `CartPage`

import { createController } from 'remix/router';

import { loadCartPage, cartPageAction } from '#/core/storefront/cart.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('CartPage', {
  load: loadCartPage,
  action: cartPageAction,
  title: 'Cart',
});

export default createController(routes.storefront.cart, {
  actions: { index: page.get, action: page.post },
});
