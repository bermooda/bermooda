// account/index: the theme's `AccountDashboard`

import { createController } from 'remix/router';

import { loadAccountDashboard } from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('AccountDashboard', {
  load: loadAccountDashboard,
  title: 'My Account',
  account: true,
});

export default createController(routes.storefront.account, {
  middleware,
  actions: { index: page.get },
});
