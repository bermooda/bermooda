// POST /api/set-locale — save the locale cookie, then redirect back
// GET /api/set-locale — redirect home

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { ADMIN_AVAILABLE_LOCALES } from '#/core/i18n/index.js';
import { appendLocaleCookie } from '#/core/i18n/index.server.js';
import { getEnabledLocales } from '#/core/settings/index.server.js';
import { parseReturnTo } from '#/core/storefront/page-context.server.js';

import { routes } from '#/routes.js';

/**
 * Persists the `locale` cookie shared by the storefront and admin switchers.
 * Accepts storefront-enabled locales plus admin UI locales; each surface
 * ignores a cookie locale it doesn't serve (see `getRequestLocale` /
 * `getAdminRequestLocale`).
 */
async function action({ request }) {
  const formData = await request.formData();
  const locale = formData.get('locale')?.toString();
  const returnTo = parseReturnTo(formData);
  const enabledLocales = await getEnabledLocales();
  const response = redirect(returnTo);

  if (
    locale &&
    (enabledLocales.includes(locale) ||
      ADMIN_AVAILABLE_LOCALES.includes(locale))
  ) {
    appendLocaleCookie(response.headers, locale);
  }

  return response;
}

async function index() {
  return redirect('/');
}

export default createController(routes.storefront.api.setLocale, {
  actions: { index, action },
});
