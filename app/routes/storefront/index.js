// index: the theme's `HomePage`

import { createController } from 'remix/router';

import { loadHomePage } from '#/core/storefront/home.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('HomePage', {
  load: loadHomePage,
  title: 'bermooda',
});

export default createController(routes.storefront, {
  actions: { index: page.get },
});
