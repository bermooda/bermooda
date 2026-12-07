// account/register: the theme's `RegisterPage`

import { createController } from 'remix/router';

import {
  loadRegisterPage,
  registerPageAction,
} from '#/core/storefront/account-auth.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('RegisterPage', {
  load: loadRegisterPage,
  action: registerPageAction,
  title: 'Create Account',
});

export default createController(routes.storefront.account.register, {
  actions: { index: page.get, action: page.post },
});
