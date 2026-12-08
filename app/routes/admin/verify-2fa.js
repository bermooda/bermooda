// /admin/verify-2fa: the email code step of a two-factor sign-in. The
// `Verify2faForm` island sends and verifies the code with the Better Auth
// two-factor endpoints.

import { createController } from 'remix/router';

import config from '#/libs/config/index.js';

import { routes } from '#/routes.js';
import { AdminVerify2faPage } from '#/ui/admin/auth-pages.jsx';
import { renderAdminAuthPage } from '#/ui/admin/page.server.jsx';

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
