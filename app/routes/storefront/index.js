// index: the theme's `HomePage`

import { createController } from 'remix/router';

import { loadHomePage } from '#/core/storefront/home.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('HomePage', {
  load: loadHomePage,
  title: 'bermooda',
});

export default createController(routes.storefront, {
  actions: { index: page.get },
});
