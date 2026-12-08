// account/wishlist: the theme's `AccountWishlistPage`

import { createController } from 'remix/router';

import {
  loadAccountWishlistPage,
  accountWishlistAction,
} from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('AccountWishlistPage', {
  load: loadAccountWishlistPage,
  action: accountWishlistAction,
  title: 'Wishlist',
  account: true,
});

export default createController(routes.storefront.account.wishlist, {
  middleware,
  actions: { index: page.get, action: page.post },
});
