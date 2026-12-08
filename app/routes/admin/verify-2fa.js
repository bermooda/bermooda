// /admin/verify-2fa: the email code step of a two-factor sign-in. The
// `Verify2faForm` island sends and verifies the code with the Better Auth
// two-factor endpoints.

import { createController } from 'remix/router';

import config from '#/libs/config';

import { routes } from '#/routes';
import { AdminVerify2faPage } from '#/ui/admin/auth-pages';
import { renderAdminAuthPage } from '#/ui/admin/page.server';

export default createController(routes.admin.verify2fa, {
  actions: {
    index(context) {
      return renderAdminAuthPage(
        context,
        AdminVerify2faPage,
        {
          authBasePath: config.auth.adminBasePath,
          successHref: '/admin/dashboard',
        },
        {
          title: 'Admin — Verify 2FA',
          description: 'Verify your admin identity',
          htmlClass: 'h-full',
        }
      );
    },
  },
});
