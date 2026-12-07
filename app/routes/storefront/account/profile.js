// account/profile: the theme's `AccountProfilePage`

import { createController } from 'remix/router';

import {
  loadAccountProfilePage,
  accountProfileAction,
} from '#/core/storefront/account.server';

import { routes } from '#/routes';
import { middleware } from '#/routes/storefront/account/_layout';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('AccountProfilePage', {
  load: loadAccountProfilePage,
  action: accountProfileAction,
  title: 'My Profile',
  account: true,
});

export default createController(routes.storefront.account.profile, {
  middleware,
  actions: { index: page.get, action: page.post },
});
