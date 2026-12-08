// account/forgot-password: the theme's `ForgotPasswordPage`

import { createController } from 'remix/router';

import {
  loadForgotPasswordPage,
  forgotPasswordPageAction,
} from '#/core/storefront/account-auth.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('ForgotPasswordPage', {
  load: loadForgotPasswordPage,
  action: forgotPasswordPageAction,
  title: 'Forgot Password',
});

export default createController(routes.storefront.account.forgotPassword, {
  actions: { index: page.get, action: page.post },
});
