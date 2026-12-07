// categories/$slug: the theme's `CategoryPage`

import { createController } from 'remix/router';

import { loadCategoryPage } from '#/core/storefront/catalog.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('CategoryPage', {
  load: loadCategoryPage,
  title: 'Category not found',
});

export default createController(routes.storefront.categories.$slug, {
  actions: { show: page.get },
});
