// checkout/index: the theme's `CheckoutLayout`

import { createController } from 'remix/router';

import {
  loadCheckoutPage,
  checkoutPageAction,
} from '#/core/storefront/checkout.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('CheckoutLayout', {
  load: loadCheckoutPage,
  action: checkoutPageAction,
  title: 'Checkout',
});

export default createController(routes.storefront.checkout, {
  actions: { index: page.get, action: page.post },
});
