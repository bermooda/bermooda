// account/forgot-password: the theme's `ForgotPasswordPage`

import { createController } from 'remix/router';

import {
  loadForgotPasswordPage,
  forgotPasswordPageAction,
} from '#/core/storefront/account-auth.server';

import { routes } from '#/routes';
import { storefrontPage } from '#/ui/storefront/page.server';

const page = storefrontPage('ForgotPasswordPage', {
  load: loadForgotPasswordPage,
  action: forgotPasswordPageAction,
  title: 'Forgot Password',
});

export default createController(routes.storefront.account.forgotPassword, {
  actions: { index: page.get, action: page.post },
});
