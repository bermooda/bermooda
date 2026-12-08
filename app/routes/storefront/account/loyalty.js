// account/loyalty: the theme's `AccountLoyaltyPage`

import { createController } from 'remix/router';

import { loadAccountLoyaltyPage } from '#/core/storefront/account.server.js';

import { routes } from '#/routes.js';
import { middleware } from '#/routes/storefront/account/_layout.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('AccountLoyaltyPage', {
  load: loadAccountLoyaltyPage,
  title: 'Loyalty Rewards',
  account: true,
});

export default createController(routes.storefront.account.loyalty, {
  middleware,
  actions: { index: page.get },
});
