// app/ui/admin/shell.jsx
// The authenticated admin chrome around every Remix admin page (port of the
// React `AdminLayout` in app/routes/admin/_layout.jsx, same markup and
// classes): the sidebar, the mobile drawer, the command palette and the
// two-factor banner. The interactive parts are islands in `public/`.

import { getAccess } from '#/ui/admin/access.js';
import { NAV_GROUPS, QUICK_ACTIONS } from '#/ui/admin/nav-config.js';
import { CommandPalette } from '#/ui/admin/public/command-palette.jsx';
import {
  MobileSidebar,
  OpenSidebarButton,
  SidebarContent,
} from '#/ui/admin/public/sidebar.jsx';
import { getColorMode, getT } from '#/ui/app-context.jsx';

/**
 * @typedef {object} AdminShellValue
 * @property {{ name: string, email: string, twoFactorEnabled?: boolean }} user
 * @property {string} pathname
 * @property {'⌘K' | 'Ctrl+K'} shortcut the command palette shortcut on the
 *   admin's platform
 * @property {boolean} [viewOnly] the user may open the page but not submit
 *   its forms
 */

/**
 * @param {import('remix/component').Handle<AdminShellValue & {
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function AdminShell(handle) {
  return () => {
    const { user, pathname, shortcut, viewOnly, children } = handle.props;
    const t = getT(handle);
    const { canOpen } = getAccess(handle);

    // Only what the user's role may open.
    const navGroups = NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => canOpen(item.href)),
    })).filter((group) => group.items.length > 0);
    const groups = navGroups.map((group) => ({
      key: group.label,
      label: t(group.label),
      icon: group.icon,
      items: group.items.map((item) => ({
        name: t(item.name),
        href: item.href,
      })),
    }));
    const sidebar = {
      groups,
      pathname,
      user: { name: user.name ?? '', email: user.email },
      dark: getColorMode(handle) === 'dark',
      labels: {
        openCommandPalette: t('admin.chrome.openCommandPalette', { shortcut }),
        closeSidebar: t('admin.chrome.closeSidebar'),
        navigation: t('admin.chrome.navigation'),
        userMenu: t('admin.chrome.userMenu'),
        lightMode: t('admin.chrome.lightMode'),
        darkMode: t('admin.chrome.darkMode'),
        viewStorefront: t('admin.chrome.viewStorefront'),
        security: t('admin.chrome.security'),
        logout: t('admin.chrome.logout'),
      },
    };
    const commandItems = [
      ...QUICK_ACTIONS.filter((item) => canOpen(item.href)),
      ...navGroups.flatMap((group) =>
        group.items.map((item) => ({ ...item, group: group.label }))
      ),
    ].map((item) => ({
      name: t(item.name),
      group: t(item.group),
      href: item.href,
      icon: item.icon,
      external: Boolean(item.external),
    }));

    const showTwoFactorBanner =
      !user.twoFactorEnabled && pathname !== '/admin/security';

    return (
      // The document is the scrollport (no overflow on main), so sticky
      // table headers stick to the viewport.
      <div className="bg-bg text-text flex min-h-full">
        <a
          href="#main-content"
          className="border-border bg-surface text-text focus:outline-accent sr-only rounded-md border px-3 py-2 text-sm font-medium shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:outline-2"
        >
          {t('admin.chrome.skipToContent')}
        </a>
        {/* Desktop sidebar (fixed, always visible on md+) */}
        <header className="bg-surface fixed hidden h-full w-64 flex-col md:flex">
          <SidebarContent {...sidebar} />
        </header>
        <MobileSidebar {...sidebar} />

        {/* Main content area */}
        <div className="flex min-w-0 flex-1 flex-col md:ml-64">
          <CommandPalette
            items={commandItems}
            labels={{
              searchPlaceholder: t('admin.command.searchPlaceholder'),
              ariaLabel: t('admin.command.ariaLabel'),
              noResults: t('admin.command.noResults', { query: '{query}' }),
              external: t('admin.command.external'),
              navigateHint: t('admin.command.navigateHint'),
              selectHint: t('admin.command.selectHint'),
              closeHint: t('admin.command.closeHint'),
            }}
          />

          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 focus:outline-none"
          >
            <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
              <div className="relative mb-2 flex items-center justify-between md:hidden">
                <OpenSidebarButton label={t('admin.chrome.openSidebar')} />
                <img
                  alt="bermooda"
                  src="/assets/images/logo-full.svg"
                  className="pointer-events-none h-5 w-auto"
                />
                <div className="w-10"></div>
              </div>
              {showTwoFactorBanner ? (
                <div className="bg-warn/10 border-warn/30 mb-4 rounded-md border p-4">
                  <p className="text-text text-sm/6">
                    {t('admin.chrome.twoFactorBanner')}{' '}
                    <a
                      href="/admin/security"
                      className="text-accent font-semibold hover:underline"
                    >
                      {t('admin.chrome.twoFactorBannerCta')}
                    </a>
                  </p>
                </div>
              ) : null}
              {viewOnly ? (
                <p className="border-border bg-surface-2 text-text-muted mb-4 rounded-md border p-4 text-sm/6">
                  {t('admin.chrome.viewOnly')}
                </p>
              ) : null}
              {children}
            </div>
          </main>
        </div>
      </div>
    );
  };
}
