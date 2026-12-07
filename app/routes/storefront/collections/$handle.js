// collections/$handle: the theme's `CollectionPage`

import { createController } from 'remix/router';

import { loadCollectionPage } from '#/core/storefront/catalog.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('CollectionPage', {
  load: loadCollectionPage,
  title: 'Collection not found',
});

export default createController(routes.storefront.collections.$handle, {
  actions: { show: page.get },
});
