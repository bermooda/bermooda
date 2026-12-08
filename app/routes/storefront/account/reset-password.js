// account/reset-password: the theme's `ResetPasswordPage`

import { createController } from 'remix/router';

import {
  loadResetPasswordPage,
  resetPasswordPageAction,
} from '#/core/storefront/account-auth.server.js';

import { routes } from '#/routes.js';
import { storefrontPage } from '#/ui/storefront/page.server.jsx';

const page = storefrontPage('ResetPasswordPage', {
  load: loadResetPasswordPage,
  action: resetPasswordPageAction,
  title: 'Reset Password',
});

export default createController(routes.storefront.account.resetPassword, {
  actions: { index: page.get, action: page.post },
});
