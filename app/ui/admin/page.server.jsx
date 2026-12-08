// app/ui/admin/page.server.jsx
// Renders the admin pages that moved to Remix, and the request context they
// render with.

import { getThemeFromRequest } from '#/utils/theme.server';
import { getAdminRequestLocale, loadMessages } from '#/core/i18n/index.server';

import { createAppContextValue } from '#/ui/app-context';
import { AppContextKey, renderPage } from '#/ui/page.server';

/**
 * Middleware of the public admin pages (sign-in, password, 2FA): the admin
 * locale and catalog (the successor of the React `public/_layout.jsx`
 * loader). No session is required.
 *
 * @type {import('remix/router').Middleware}
 */
export async function adminPublicMiddleware(context, next) {
  const locale = await getAdminRequestLocale(context.request);
  const messages = await loadMessages(locale);
  context.set(
    AppContextKey,
    createAppContextValue({
      locale,
      messages,
      colorMode: getThemeFromRequest(context.request),
    })
  );
  return next();
}

/**
 * @typedef {object} AdminAuthPageOptions
 * @property {string} title
 * @property {string} description
 * @property {number} [status]
 * @property {HeadersInit} [headers]
 * @property {string} [htmlClass] defaults to `h-full bg-bg`
 */

/**
 * Renders an admin auth page (`Page` with `props`): full height, not indexed
 * by search engines (React: the routes' `handle` and `meta` exports).
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/component').Component<any>} Page
 * @param {Record<string, unknown>} props
 * @param {AdminAuthPageOptions} options
 * @returns {Promise<Response>}
 */
export function renderAdminAuthPage(context, Page, props, options) {
  const { title, description, status, headers, htmlClass } = options;
  return renderPage(context, <Page {...props} />, {
    title,
    description,
    status,
    headers,
    htmlClass: htmlClass ?? 'h-full bg-bg',
    bodyClass: 'h-full',
    head: <meta name="robots" content="noindex, nofollow" />,
  });
}
