// account/index: the theme's `AccountDashboard`

import { createController } from 'remix/router';

import { loadAccountDashboard } from '#/core/storefront/account.server';

import { routes } from '#/routes';
import { middleware } from '#/routes/storefront/account/_layout';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('AccountDashboard', {
  load: loadAccountDashboard,
  title: 'My Account',
  account: true,
});

export default createController(routes.storefront.account, {
  middleware,
  actions: { index: page.get },
});
