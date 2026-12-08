// categories/$slug: the theme's `CategoryPage`

import { createController } from 'remix/router';

import { loadCategoryPage } from '#/core/storefront/catalog.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('CategoryPage', {
  load: loadCategoryPage,
  title: 'Category not found',
});

export default createController(routes.storefront.categories.$slug, {
  actions: { show: page.get },
});
