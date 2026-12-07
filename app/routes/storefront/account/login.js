// account/login: the theme's `LoginPage`

import { createController } from 'remix/router';

import {
  loadLoginPage,
  loginPageAction,
} from '#/core/storefront/account-auth.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('LoginPage', {
  load: loadLoginPage,
  action: loginPageAction,
  title: 'Sign In',
});

export default createController(routes.storefront.account.login, {
  actions: { index: page.get, action: page.post },
});
