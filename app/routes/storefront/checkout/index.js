// checkout/index: the theme's `CheckoutLayout`

import { createController } from 'remix/router';

import {
  loadCheckoutPage,
  checkoutPageAction,
} from '#/core/storefront/checkout.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('CheckoutLayout', {
  load: loadCheckoutPage,
  action: checkoutPageAction,
  title: 'Checkout',
});

export default createController(routes.storefront.checkout, {
  actions: { index: page.get, action: page.post },
});
