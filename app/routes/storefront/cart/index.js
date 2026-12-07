// cart/index: the theme's `CartPage`

import { createController } from 'remix/router';

import { loadCartPage, cartPageAction } from '#/core/storefront/cart.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('CartPage', {
  load: loadCartPage,
  action: cartPageAction,
  title: 'Cart',
});

export default createController(routes.storefront.cart, {
  actions: { index: page.get, action: page.post },
});
