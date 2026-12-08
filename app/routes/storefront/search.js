// search: the theme's `SearchPage`

import { createController } from 'remix/router';

import { loadSearchPage } from '#/core/storefront/catalog.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('SearchPage', {
  load: loadSearchPage,
  title: ({ query }) => (query ? `Search results for "${query}"` : 'Search'),
  metaTags: [{ name: 'robots', content: 'noindex' }],
});

export default createController(routes.storefront.search, {
  actions: { index: page.get },
});
