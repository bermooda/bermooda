// /admin/login: the sign-in form lives at /admin; keep `returnTo`.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { routes } from '#/routes.js';

export default createController(routes.admin.login, {
  actions: {
    index(context) {
      const returnTo = context.url.searchParams.get('returnTo');
      return redirect(
        returnTo ? `/admin?returnTo=${encodeURIComponent(returnTo)}` : '/admin',
        302
      );
    },
  },
});
