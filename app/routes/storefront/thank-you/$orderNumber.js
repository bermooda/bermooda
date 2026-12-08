// thank-you/$orderNumber: the theme's `CheckoutThankYouPage`

import { createController } from 'remix/router';

import { loadThankYouPage } from '#/core/storefront/checkout.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('CheckoutThankYouPage', {
  load: loadThankYouPage,
  title: ({ order }) => `Order ${order?.orderNumber ?? ''} – Thank you!`,
});

export default createController(routes.storefront.thankYou.$orderNumber, {
  actions: { show: page.get },
});
