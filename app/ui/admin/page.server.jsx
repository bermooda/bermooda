// app/ui/admin/page.server.jsx
// Renders the admin pages that moved to Remix, and the request context they
// render with.

import { createContextKey } from 'remix/router';

import { getThemeFromRequest } from '#/utils/theme.server.js';
import {
  adminAuthContext,
  adminAuthMiddleware,
} from '#/libs/auth/admin/index.server.js';
import {
  getAdminRequestLocale,
  loadMessages,
} from '#/core/i18n/index.server.js';
import { getPermissionCheck } from '#/core/rbac/index.server.js';

import { ADMIN_ACCESS, AdminAccess } from '#/ui/admin/access.js';
import { AdminForbiddenPage } from '#/ui/admin/forbidden-page.jsx';
import { NAV_GROUPS } from '#/ui/admin/nav-config.js';
import { AdminShell } from '#/ui/admin/shell.jsx';
import { createAppContextValue } from '#/ui/app-context.jsx';
import {
  AppContextKey,
  getRequestAppContext,
  renderPage,
} from '#/ui/page.server.jsx';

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

/**
 * Request context key for the admin shell data of a signed-in page (the
 * user, the current path, the command palette shortcut) and `can`, the
 * user's permission check. `adminMiddleware` sets it.
 *
 * @type {import('remix/router').ContextKey<
 *   import('#/ui/admin/shell.jsx').AdminShellValue & {
 *     can: import('#/ui/admin/access.js').Can,
 *   }
 * >}
 */
export const AdminShellKey = createContextKey();

/**
 * `⌘K` on Apple platforms, `Ctrl+K` elsewhere (React read `navigator`).
 *
 * @param {Request} request
 */
function commandPaletteShortcut(request) {
  const userAgent = request.headers.get('User-Agent') ?? '';
  return /Mac OS X|Macintosh|iPhone|iPad|iPod/.test(userAgent)
    ? '⌘K'
    : 'Ctrl+K';
}

/**
 * Middleware of the signed-in admin pages (the successor of the React
 * `_layout.jsx` loader): requires an admin session (`adminAuthMiddleware`,
 * which redirects to sign-in), then loads the admin locale, the shell data
 * and the user's permissions. `requireAccess` checks them.
 *
 * @type {import('remix/router').Middleware}
 */
export function adminMiddleware(context, next) {
  return adminAuthMiddleware(context, () =>
    adminPublicMiddleware(context, async () => {
      const user = context.get(adminAuthContext);
      context.set(AdminShellKey, {
        user,
        pathname: context.url.pathname,
        shortcut: commandPaletteShortcut(context.request),
        can: await getPermissionCheck(user.role),
      });
      return next();
    })
  );
}

/**
 * Middleware that answers with the 403 page unless the user has the
 * permissions `ADMIN_ACCESS` lists for a page. A page it does not list is
 * closed to everyone. Runs after `adminMiddleware`.
 *
 * @param {object} node the page's route map node
 * @returns {import('remix/router').Middleware}
 */
export function requireAccess(node) {
  const access = ADMIN_ACCESS.get(node);
  return (context, next) => {
    const shell = context.get(AdminShellKey);
    const required = ['GET', 'HEAD'].includes(context.method)
      ? access?.read
      : access?.write;
    if (!required?.every(shell.can)) return renderForbiddenPage(context);

    context.set(AdminShellKey, {
      ...shell,
      viewOnly: Boolean(node.action) && !access.write.every(shell.can),
    });
    return next();
  };
}

/**
 * The 403 page of a signed-in admin user, inside the admin shell; JSON for
 * islands that fetch it.
 *
 * @param {import('remix/router').RequestContext} context
 * @returns {Promise<Response> | Response}
 */
export function renderForbiddenPage(context) {
  const { t } = getRequestAppContext(context);
  if (context.request.headers.get('Accept') === 'application/json') {
    return Response.json(
      { error: t('admin.forbidden.title') },
      { status: 403 }
    );
  }
  return renderAdminPage(
    context,
    AdminForbiddenPage,
    {},
    { title: t('admin.forbidden.title'), status: 403 }
  );
}

/**
 * The document title of a page whose handler sets none: `<heading> —
 * <section>`, or `<section> — Admin` for the section's list. The section is
 * the sidebar item the page belongs to.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string | ((t: (key: string, params?: Record<string, string | number>) => string) => string)} [heading]
 */
export function adminPageTitle(context, heading) {
  const { t } = context.get(AppContextKey);
  const { pathname } = context.get(AdminShellKey);
  const item = NAV_GROUPS.flatMap((group) => group.items).find(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`)
  );
  const name = typeof heading === 'function' ? heading(t) : heading;
  return [name, item && t(item.name), name && item ? null : 'Admin']
    .filter(Boolean)
    .join(' — ');
}

/**
 * Renders a signed-in admin page (`Page` with `props`) inside the admin
 * shell.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/component').Component<any>} Page
 * @param {Record<string, unknown>} props
 * @param {{
 *   title?: string,
 *   heading?: Parameters<typeof adminPageTitle>[1],
 *   description?: string,
 *   status?: number,
 *   headers?: HeadersInit,
 * }} [options] `title`: the whole document title; without it the title is
 *   built from `heading`, the page's `<h1>` (`adminPageTitle`)
 * @returns {Promise<Response>}
 */
export function renderAdminPage(context, Page, props, options = {}) {
  const { title, heading, description, status, headers } = options;
  const { can, ...shell } = context.get(AdminShellKey);
  return renderPage(
    context,
    <AdminAccess can={can}>
      <AdminShell {...shell}>
        <Page {...props} />
      </AdminShell>
    </AdminAccess>,
    {
      title: title ?? adminPageTitle(context, heading),
      description,
      status,
      headers,
      htmlClass: 'h-full',
      bodyClass: 'h-full',
    }
  );
}
