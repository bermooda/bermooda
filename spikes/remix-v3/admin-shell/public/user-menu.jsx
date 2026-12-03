// Port of AdminUserMenu: @remix-run/ui/menu replaces Headless UI <Menu>.
// Class strings are copied verbatim except the Headless-specific state
// variants, mapped 1:1 to what @remix-run/ui emits:
//   data-focus:  → data-highlighted:   (item highlight)
//   data-active: → aria-expanded:      (trigger pressed/open)
import * as menu from '@remix-run/ui/menu';
import { clientEntry, on } from 'remix/component';

import { isDark, toggleColorMode } from './color-mode';
import { Icon } from './icons';

const ITEM =
  'text-text data-highlighted:bg-accent data-highlighted:text-accent-fg group col-span-full grid w-full cursor-default grid-cols-[auto_1fr] items-center rounded-lg px-3 py-1.5 text-left text-sm focus:outline-hidden';
const ITEM_ICON =
  'text-text-muted group-data-highlighted:text-accent-fg mr-2 h-4 w-4';

export const AdminUserMenu = clientEntry(
  import.meta.url,
  function AdminUserMenu(handle) {
    // Server knows the color mode from the `theme` cookie; after hydration the
    // <html class="dark"> toggle is the source of truth.
    let hydrated = false;
    if (typeof window !== 'undefined') {
      handle.queueTask(() => (hydrated = true));
      window.addEventListener('admin:color-mode', () => handle.update(), {
        signal: handle.signal,
      });
    }
    return () => {
      const { user, labels } = handle.props;
      const dark = hydrated ? isDark() : Boolean(handle.props.dark);
      return (
        <menu.Context label={labels.menu}>
          <button
            type="button"
            // Headless UI: anchor="top end" + --anchor-gap 8px + --anchor-offset 6px.
            mix={menu.trigger({ placement: 'top-end', offset: 8, offsetX: 6 })}
            className="text-text aria-expanded:bg-surface-2 hover:bg-surface-2 flex w-full cursor-default items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm font-medium"
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span className="border-border bg-surface-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
                <Icon
                  name="UserIconSolid"
                  className="text-text-muted h-5 w-5"
                />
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
            <Icon
              name="ChevronUpIcon"
              className="text-text-muted h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          </button>
          <div
            mix={menu.popover()}
            className="border-border bg-surface isolate z-30 w-max min-w-56 overflow-y-auto rounded-xl border p-1 shadow-lg"
          >
            <div mix={menu.list()} className="focus:outline-hidden">
              <button
                type="button"
                mix={[
                  menu.item({ name: 'color-mode' }),
                  on('click', toggleColorMode),
                ]}
                className={ITEM}
              >
                <Icon
                  name={dark ? 'SunIcon' : 'MoonIcon'}
                  className={ITEM_ICON}
                />
                {dark ? labels.lightMode : labels.darkMode}
              </button>
              <hr className="border-border -mx-0.75 my-1 block" />
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                mix={menu.item({ name: 'storefront' })}
                className={ITEM}
              >
                <Icon name="ComputerDesktopIcon" className={ITEM_ICON} />
                {labels.viewStorefront}
              </a>
              <hr className="border-border -mx-0.75 my-1 block" />
              <a
                href="/admin/security"
                mix={menu.item({ name: 'security' })}
                className={ITEM}
              >
                <Icon name="ShieldCheckIcon" className={ITEM_ICON} />
                {labels.security}
              </a>
              <hr className="border-border -mx-0.75 my-1 block" />
              <a
                href="/admin/logout"
                mix={menu.item({ name: 'logout' })}
                className={ITEM}
              >
                <Icon
                  name="ArrowRightStartOnRectangleIcon"
                  className={ITEM_ICON}
                />
                {labels.logout}
              </a>
            </div>
          </div>
        </menu.Context>
      );
    };
  }
);
