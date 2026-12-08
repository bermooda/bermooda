// pages/$slug: the theme's `PagePage`

import { createController } from 'remix/router';

import { loadContentPage } from '#/core/storefront/content.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('PagePage', {
  load: loadContentPage,
  title: 'Page not found',
});

export default createController(routes.storefront.pages.$slug, {
  actions: { show: page.get },
});
