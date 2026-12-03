// Port of SidebarContent + NavGroup + NavLink. One island: group expansion
// and the scrolled-header hairline are local state, exactly as in React.
import { clientEntry, on } from 'remix/component';

import { Icon } from './icons';
import { AdminUserMenu } from './user-menu';

function isActive(pathname, href) {
  if (href === '/admin/dashboard') return pathname === href;
  return pathname === href || pathname.startsWith(href + '/');
}

export const SidebarContent = clientEntry(
  import.meta.url,
  function SidebarContent(handle) {
    let headerScrolled = false;
    const expanded = new Set();

    return () => {
      const { groups, pathname, user, labels, mobile } = handle.props;
      return (
        <div className="flex h-full flex-col">
          <div className="relative flex items-center justify-between gap-2 px-4 py-4">
            <a
              href="/admin/dashboard"
              className="text-text flex min-w-0 items-center px-1"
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
                mix={on('click', () =>
                  window.dispatchEvent(new Event('admin:command-palette'))
                )}
              >
                <Icon
                  name="MagnifyingGlassIcon"
                  className="h-5 w-5"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className="text-text-muted hover:text-text md:hidden"
                mix={on('click', () =>
                  window.dispatchEvent(new Event('admin:sidebar-close'))
                )}
              >
                <span className="sr-only">{labels.closeSidebar}</span>
                <Icon name="XMarkIcon" className="h-6 w-6" />
              </button>
            </div>
            <div
              aria-hidden="true"
              className={`bg-border/50 pointer-events-none absolute inset-x-0 bottom-0 h-px transition-opacity duration-200 ${
                headerScrolled ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          <div
            className="min-h-0 flex-1 overflow-y-auto"
            mix={on('scroll', (event) => {
              const next = event.currentTarget.scrollTop > 0;
              if (next !== headerScrolled) {
                headerScrolled = next;
                handle.update();
              }
            })}
          >
            <nav className="space-y-4 px-3 py-4">
              {groups.map((group) => {
                const active = group.items.some((item) =>
                  isActive(pathname, item.href)
                );
                const isExpanded = active || expanded.has(group.label);
                const panelId = `nav-group-${group.key}${mobile ? '-m' : ''}`;
                return (
                  <div className="space-y-1" key={group.key}>
                    <button
                      type="button"
                      id={`${panelId}-trigger`}
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      mix={on('click', () => {
                        if (expanded.has(group.label))
                          expanded.delete(group.label);
                        else expanded.add(group.label);
                        handle.update();
                      })}
                      className="text-text-muted hover:text-text group flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs font-semibold tracking-wider uppercase transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          name={group.icon}
                          className="text-text-muted/80 group-hover:text-text h-5 w-5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{group.label}</span>
                      </span>
                      <Icon
                        name={isExpanded ? 'ChevronUpIcon' : 'ChevronDownIcon'}
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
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
                              key={item.href}
                              href={item.href}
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

          <div className="border-border/50 bg-surface shrink-0 border-t p-3">
            <AdminUserMenu
              user={user}
              labels={labels}
              dark={handle.props.dark}
            />
          </div>
        </div>
      );
    };
  }
);
