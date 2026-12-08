// products/$slug: the theme's `ProductPage`

import { createController } from 'remix/router';

import {
  loadProductPage,
  productPageAction,
} from '#/core/storefront/product.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('ProductPage', {
  load: loadProductPage,
  action: productPageAction,
  title: 'Product not found',
});

export default createController(routes.storefront.products.$slug, {
  actions: { show: page.get, action: page.post },
});
