// products/$slug: the theme's `ProductPage`

import { createController } from 'remix/router';

import {
  loadProductPage,
  productPageAction,
} from '#/core/storefront/product.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('ProductPage', {
  load: loadProductPage,
  action: productPageAction,
  title: 'Product not found',
});

export default createController(routes.storefront.products.$slug, {
  actions: { show: page.get, action: page.post },
});
