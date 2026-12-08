// app/ui/admin/public/sidebar.jsx
// Islands of the admin shell (port of SidebarContent, NavGroup, NavLink,
// AdminUserMenu and MobileSidebar in app/routes/admin/_layout.jsx, same
// markup and classes). Headless UI's state variants are mapped to the
// attributes @remix-run/ui sets (scripts/codemods/headless-variants.mjs).
//
// The islands talk through window events: `admin:command-palette` opens the
// command palette, `admin:sidebar-open` / `admin:sidebar-close` the mobile
// drawer, `admin:color-mode` follows the color mode toggle.

import { clientEntry, on, ref } from 'remix/component';

import { isDark, toggleColorMode } from '#/ui/admin/public/color-mode';
import * as outline from '#/ui/public/icons/outline-24';
import {
  ArrowRightStartOnRectangleIcon,
  Bars3Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  ComputerDesktopIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  ShieldCheckIcon,
  SunIcon,
  XMarkIcon,
} from '#/ui/public/icons/outline-24';
import { UserIcon as UserIconSolid } from '#/ui/public/icons/solid-24';
import {
  Menu,
  MenuButton,
  MenuItem,
  MenuItems,
  MenuSeparator,
} from '#/ui/public/menu';

/**
 * @typedef {object} SidebarGroup
 * @property {string} key the message key of the label (stable id)
 * @property {string} label translated
 * @property {string} icon a Heroicons outline name
 * @property {{ name: string, href: string }[]} items names translated
 */

/**
 * @typedef {object} SidebarUser
 * @property {string} name
 * @property {string} email
 */

/**
 * @typedef {Record<
 *   | 'openCommandPalette' | 'closeSidebar' | 'userMenu' | 'lightMode'
 *   | 'darkMode' | 'viewStorefront' | 'security' | 'logout',
 *   string
 * >} SidebarLabels
 */

/**
 * @typedef {object} SidebarProps
 * @property {SidebarGroup[]} groups
 * @property {string} pathname the current page, for the active link
 * @property {SidebarUser} user
 * @property {SidebarLabels} labels
 * @property {boolean} dark the color mode the server rendered
 * @property {string[]} documentPaths hrefs React Router still serves: links
 *   to them load the document (`data-rmx-document`)
 */

const ITEM =
  'text-text data-[highlighted=true]:bg-accent data-[highlighted=true]:text-accent-fg group col-span-full grid w-full cursor-default grid-cols-[auto_1fr] items-center rounded-lg px-3 py-1.5 text-left text-sm focus:outline-hidden';
const ITEM_ICON =
  'text-text-muted group-data-[highlighted=true]:text-accent-fg mr-2 h-4 w-4';

/**
 * Whether `href` is the current page or one of its children.
 *
 * @param {string} pathname
 * @param {string} href
 */
export function isActive(pathname, href) {
  if (href === '/admin/dashboard') return pathname === href;
  return pathname === href || pathname.startsWith(href + '/');
}

/**
 * `data-rmx-document` for a link React Router serves.
 *
 * @param {string[]} documentPaths
 * @param {string} href
 */
function linkProps(documentPaths, href) {
  return documentPaths.includes(href) ? { 'data-rmx-document': '' } : {};
}

/** @param {string} name */
function emit(name) {
  window.dispatchEvent(new Event(name));
}

/**
 * The user menu at the bottom of the sidebar: color mode, storefront,
 * security, sign-out.
 *
 * @param {import('remix/component').Handle<{
 *   user: SidebarUser,
 *   labels: SidebarLabels,
 *   dark: boolean,
 * }>} handle
 */
function AdminUserMenu(handle) {
  // The server knows the color mode from the `theme` cookie; once hydrated,
  // the `dark` class on <html> is the truth.
  let hydrated = false;
  handle.queueTask(() => {
    hydrated = true;
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('admin:color-mode', () => handle.update(), {
      signal: handle.signal,
    });
  }

  return () => {
    const { user, labels } = handle.props;
    const dark = hydrated ? isDark() : handle.props.dark;
    return (
      <Menu label={labels.userMenu}>
        {/* Headless UI: anchor="top end", --anchor-gap 8px, --anchor-offset 6px */}
        <MenuButton
          placement="top-end"
          offset={8}
          offsetX={6}
          className="text-text aria-expanded:bg-surface-2 hover:bg-surface-2 flex w-full cursor-default items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm font-medium"
        >
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span className="border-border bg-surface-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
              <UserIconSolid className="text-text-muted h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="text-text block truncate text-sm font-medium">
                {user.name.split(' ')[0]}
              </span>
              <span className="text-text-muted block truncate text-xs font-normal">
                {user.email}
              </span>
            </span>
          </span>
          <ChevronUpIcon
            className="text-text-muted h-4 w-4 shrink-0"
            aria-hidden="true"
          />
        </MenuButton>

        <MenuItems className="border-border bg-surface isolate z-30 w-max min-w-56 overflow-y-auto rounded-xl border p-1 shadow-lg">
          <MenuItem
            name="color-mode"
            className={ITEM}
            onSelect={toggleColorMode}
          >
            {dark ? (
              <SunIcon className={ITEM_ICON} />
            ) : (
              <MoonIcon className={ITEM_ICON} />
            )}
            {dark ? labels.lightMode : labels.darkMode}
          </MenuItem>

          <MenuSeparator />

          <MenuItem
            name="storefront"
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className={ITEM}
          >
            <ComputerDesktopIcon className={ITEM_ICON} />
            {labels.viewStorefront}
          </MenuItem>

          <MenuSeparator />

          <MenuItem name="security" href="/admin/security" className={ITEM}>
            <ShieldCheckIcon className={ITEM_ICON} />
            {labels.security}
          </MenuItem>

          <MenuSeparator />

          <MenuItem name="logout" href="/admin/logout" className={ITEM}>
            <ArrowRightStartOnRectangleIcon className={ITEM_ICON} />
            {labels.logout}
          </MenuItem>
        </MenuItems>
      </Menu>
    );
  };
}

/**
 * Logo, search button, the nav groups and the user menu. Rendered by the
 * desktop sidebar and inside the mobile drawer (`mobile`).
 *
 * @param {import('remix/component').Handle<SidebarProps & { mobile?: boolean }>} handle
 */
export const SidebarContent = clientEntry(
  import.meta.url,
  function SidebarContent(handle) {
    let headerScrolled = false;
    /** @type {Set<string>} groups the admin opened */
    const expanded = new Set();

    return () => {
      const { groups, pathname, user, labels, dark, documentPaths, mobile } =
        handle.props;
      return (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="relative flex items-center justify-between gap-2 px-4 py-4">
            <a
              href="/admin/dashboard"
              className="text-text flex min-w-0 items-center px-1"
              {...linkProps(documentPaths, '/admin/dashboard')}
            >
              <img
                alt="bermooda"
                src="/assets/images/logo-full.svg"
                className="h-5 w-auto shrink-0"
              />
            </a>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="text-text-muted hover:bg-surface-2 hover:text-text rounded-md p-2"
                aria-label={labels.openCommandPalette}
                mix={on('click', () => {
                  emit('admin:sidebar-close');
                  emit('admin:command-palette');
                })}
              >
                <MagnifyingGlassIcon className="h-5 w-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="text-text-muted hover:text-text md:hidden"
                mix={on('click', () => emit('admin:sidebar-close'))}
              >
                <span className="sr-only">{labels.closeSidebar}</span>
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div
              aria-hidden="true"
              className={`bg-border/50 pointer-events-none absolute inset-x-0 bottom-0 h-px transition-opacity duration-200 ${
                headerScrolled ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          {/* Nav */}
          <div
            className="min-h-0 flex-1 overflow-y-auto"
            mix={on('scroll', (event) => {
              const next = event.currentTarget.scrollTop > 0;
              if (next === headerScrolled) return;
              headerScrolled = next;
              handle.update();
            })}
          >
            <nav className="space-y-4 px-3 py-4">
              {groups.map((group) => {
                const active = group.items.some((item) =>
                  isActive(pathname, item.href)
                );
                const isExpanded = active || expanded.has(group.key);
                const panelId = `nav-group-${group.key.toLowerCase().replace(/\s+/g, '-')}${mobile ? '-mobile' : ''}`;
                const GroupIcon = outline[group.icon];
                return (
                  <div key={group.key} className="space-y-1">
                    <button
                      type="button"
                      id={`${panelId}-trigger`}
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      className="text-text-muted hover:text-text group flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs font-semibold tracking-wider uppercase transition-colors"
                      mix={on('click', () => {
                        if (expanded.has(group.key)) expanded.delete(group.key);
                        else expanded.add(group.key);
                        handle.update();
                      })}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <GroupIcon
                          className="text-text-muted/80 group-hover:text-text h-5 w-5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{group.label}</span>
                      </span>
                      {isExpanded ? (
                        <ChevronUpIcon
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDownIcon
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                    {isExpanded ? (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={`${panelId}-trigger`}
                      >
                        {group.items.map((item) => {
                          const current = isActive(pathname, item.href);
                          return (
                            <a
                              key={item.name}
                              href={item.href}
                              {...linkProps(documentPaths, item.href)}
                              aria-current={current ? 'page' : undefined}
                              className={`block rounded-md py-2 pr-3 pl-11 text-sm font-medium transition-colors ${
                                current
                                  ? 'bg-surface-2 text-text'
                                  : 'text-text-muted hover:bg-surface-2/60 hover:text-text'
                              }`}
                            >
                              {item.name}
                            </a>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </div>

          {/* User menu pinned to the bottom */}
          <div className="border-border/50 bg-surface shrink-0 border-t p-3">
            <AdminUserMenu user={user} labels={labels} dark={dark} />
          </div>
        </div>
      );
    };
  }
);

/**
 * The slide-in sidebar below `md`, on a native `<dialog>` (focus trap,
 * Escape and the top layer; React used a Headless UI Transition in the page
 * flow). The `data-closed` transition classes are the React ones.
 *
 * @param {import('remix/component').Handle<SidebarProps>} handle
 */
export const MobileSidebar = clientEntry(
  import.meta.url,
  function MobileSidebar(handle) {
    /** @type {HTMLDialogElement | null} */
    let dialog = null;
    let closed = true;
    let timer = 0;

    function open() {
      if (!dialog || dialog.open) return;
      clearTimeout(timer);
      dialog.showModal();
      requestAnimationFrame(() => {
        closed = false;
        handle.update();
      });
    }

    function close() {
      if (!dialog?.open || closed) return;
      closed = true;
      handle.update();
      timer = window.setTimeout(() => dialog?.close(), 300);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('admin:sidebar-open', open, {
        signal: handle.signal,
      });
      window.addEventListener('admin:sidebar-close', close, {
        signal: handle.signal,
      });
      handle.signal.addEventListener('abort', () => clearTimeout(timer));
    }

    return () => {
      const dataClosed = closed ? '' : undefined;
      return (
        <dialog
          className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-transparent md:hidden"
          mix={[
            ref((node) => {
              dialog = node;
            }),
            on('cancel', (event) => {
              event.preventDefault();
              close();
            }),
          ]}
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-10 bg-black/40 transition duration-300 data-closed:opacity-0"
            data-closed={dataClosed}
            mix={on('click', close)}
          />

          {/* Drawer */}
          <div
            className="fixed inset-y-0 left-0 z-20 w-72 p-2 transition duration-300 data-closed:-translate-x-full"
            data-closed={dataClosed}
            mix={on('click', (event) => {
              // Following a link closes the drawer, as React's onClick on
              // every nav link did.
              const target = /** @type {Element} */ (event.target);
              if (target.closest?.('a[href]')) close();
            })}
          >
            <div className="border-border bg-surface flex h-full flex-col overflow-hidden rounded-xl border shadow-lg">
              <SidebarContent {...handle.props} mobile />
            </div>
          </div>
        </dialog>
      );
    };
  }
);

/**
 * The menu button that opens the mobile drawer.
 *
 * @param {import('remix/component').Handle<{ label: string }>} handle
 */
export const OpenSidebarButton = clientEntry(
  import.meta.url,
  function OpenSidebarButton(handle) {
    return () => (
      <button
        type="button"
        className="text-text-muted hover:bg-surface-2 hover:text-text relative z-10 -ml-1 rounded-md p-2"
        aria-label={handle.props.label}
        mix={on('click', () => emit('admin:sidebar-open'))}
      >
        <Bars3Icon className="h-6 w-6" />
      </button>
    );
  }
);
