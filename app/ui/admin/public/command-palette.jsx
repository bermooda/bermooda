// app/ui/admin/public/command-palette.jsx
// Island: the admin command palette (port of
// app/components/admin/command-palette.jsx and use-command-palette.jsx, same
// markup and classes). Cmd/Ctrl+K or an `admin:command-palette` window event
// toggles it; arrows move, Enter opens, Escape closes.

import { clientEntry, navigate, on, ref } from 'remix/component';

import { cx } from '#/ui/public/cx.js';
import { Dialog } from '#/ui/public/dialog.jsx';
import * as outline from '#/ui/public/icons/outline-24.js';
import { MagnifyingGlassIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {object} CommandItem
 * @property {string} name translated
 * @property {string} group translated section label
 * @property {string} href
 * @property {string} icon a Heroicons outline name
 * @property {boolean} [external] opens in a new tab
 */

/**
 * @typedef {Record<
 *   | 'searchPlaceholder' | 'ariaLabel' | 'noResults' | 'external'
 *   | 'navigateHint' | 'selectHint' | 'closeHint',
 *   string
 * >} CommandPaletteLabels `noResults` contains `{query}`
 */

const LISTBOX_ID = 'admin-command-listbox';

/**
 * Items whose name or section contains `query` (case-insensitive).
 *
 * @param {CommandItem[]} items
 * @param {string} query
 */
function filterItems(items, query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(normalized) ||
      item.group.toLowerCase().includes(normalized)
  );
}

/**
 * Items by section, in order.
 *
 * @param {CommandItem[]} items
 * @returns {{ label: string, items: CommandItem[] }[]}
 */
function groupItems(items) {
  /** @type {Map<string, CommandItem[]>} */
  const groups = new Map();
  for (const item of items) {
    const list = groups.get(item.group);
    if (list) list.push(item);
    else groups.set(item.group, [item]);
  }
  return Array.from(groups, ([label, list]) => ({ label, items: list }));
}

/**
 * @param {import('remix/component').Handle<{
 *   items: CommandItem[],
 *   labels: CommandPaletteLabels,
 * }>} handle
 */
export const CommandPalette = clientEntry(
  import.meta.url,
  function CommandPalette(handle) {
    let open = false;
    let query = '';
    let selectedIndex = 0;
    /** @type {HTMLInputElement | null} */
    let input = null;

    /** @param {boolean} next */
    function setOpen(next) {
      if (next === open) return;
      open = next;
      if (!open) {
        query = '';
        selectedIndex = 0;
      }
      handle.update();
      if (open) {
        requestAnimationFrame(() => {
          input?.focus();
          input?.select();
        });
      }
    }

    function filtered() {
      return filterItems(handle.props.items, query);
    }

    /** @param {number} index */
    function select(index) {
      selectedIndex = index;
      handle.update();
      requestAnimationFrame(() => {
        document
          .getElementById(`${LISTBOX_ID}-item-${index}`)
          ?.scrollIntoView({ block: 'nearest' });
      });
    }

    /** @param {CommandItem} item */
    function openItem(item) {
      setOpen(false);
      if (item.external) {
        window.open(item.href, '_blank', 'noopener,noreferrer');
      } else {
        void navigate(item.href);
      }
    }

    /** @param {KeyboardEvent} event */
    function keydown(event) {
      const items = filtered();
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (items.length === 0) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        select((selectedIndex + step + items.length) % items.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const item = items[selectedIndex];
        if (item) openItem(item);
      } else if (event.key === 'Escape') {
        // A search field with text clears itself on Escape instead of
        // cancelling the dialog; Headless UI closed on the first Escape.
        event.preventDefault();
        setOpen(false);
      }
    }

    if (typeof window !== 'undefined') {
      const { signal } = handle;
      document.addEventListener(
        'keydown',
        (event) => {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === 'k'
          ) {
            event.preventDefault();
            setOpen(!open);
          }
        },
        { signal }
      );
      window.addEventListener('admin:command-palette', () => setOpen(true), {
        signal,
      });
    }

    return () => {
      const { labels } = handle.props;
      const items = filtered();
      const groups = groupItems(items);
      let flatIndex = -1;

      return (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          label={labels.ariaLabel}
          backdropClassName="bg-black/50 backdrop-blur-[1px] transition-opacity starting:opacity-0 data-[state=closed]:opacity-0"
          panelClassName="border-border bg-surface inset-x-0 top-[12vh] mx-auto w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border shadow-2xl transition starting:scale-95 starting:opacity-0 data-[state=closed]:scale-95 data-[state=closed]:opacity-0 sm:top-[14vh] sm:w-[calc(100%-3rem)]"
        >
          <div className="border-border flex items-center gap-3 border-b px-4">
            <MagnifyingGlassIcon
              className="text-text-muted h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              aria-label={labels.searchPlaceholder}
              placeholder={labels.searchPlaceholder}
              className="text-text placeholder:text-text-muted w-full bg-transparent py-4 text-sm outline-none"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={LISTBOX_ID}
              aria-activedescendant={
                items[selectedIndex]
                  ? `${LISTBOX_ID}-item-${selectedIndex}`
                  : undefined
              }
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              mix={[
                ref((node) => {
                  input = node;
                }),
                on('input', (event) => {
                  query = event.currentTarget.value;
                  selectedIndex = 0;
                  handle.update();
                }),
                on('keydown', keydown),
              ]}
            />
          </div>

          <div
            id={LISTBOX_ID}
            role="listbox"
            tabIndex={-1}
            aria-label={labels.ariaLabel}
            hidden={items.length === 0}
            className="max-h-[min(24rem,calc(100vh-12rem))] overflow-y-auto p-2"
          >
            {groups.map((group, groupIndex) => (
              <div
                key={group.label}
                role="group"
                aria-labelledby={`${LISTBOX_ID}-group-${groupIndex}`}
                className="mb-2 last:mb-0"
              >
                <p
                  id={`${LISTBOX_ID}-group-${groupIndex}`}
                  role="presentation"
                  className="text-text-muted px-3 py-1.5 text-xs font-semibold tracking-wider uppercase"
                >
                  {group.label}
                </p>
                <ul role="presentation" className="space-y-0.5">
                  {group.items.map((item) => {
                    flatIndex += 1;
                    const itemIndex = flatIndex;
                    const isSelected = itemIndex === selectedIndex;
                    const ItemIcon = outline[item.icon];
                    return (
                      <li
                        key={`${item.group}-${item.href}`}
                        role="presentation"
                      >
                        <button
                          id={`${LISTBOX_ID}-item-${itemIndex}`}
                          type="button"
                          role="option"
                          tabIndex={-1}
                          aria-selected={isSelected}
                          className={cx(
                            'group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm',
                            isSelected
                              ? 'bg-accent text-accent-fg'
                              : 'text-text hover:bg-surface-2'
                          )}
                          mix={[
                            on('mouseenter', () => {
                              if (selectedIndex === itemIndex) return;
                              selectedIndex = itemIndex;
                              handle.update();
                            }),
                            on('click', () => openItem(item)),
                          ]}
                        >
                          <ItemIcon
                            className={cx(
                              'h-5 w-5 shrink-0',
                              isSelected
                                ? 'text-accent-fg'
                                : 'text-text-muted group-hover:text-text'
                            )}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {item.name}
                          </span>
                          {item.external ? (
                            <span
                              className={cx(
                                'text-xs',
                                isSelected
                                  ? 'text-accent-fg/80'
                                  : 'text-text-muted'
                              )}
                            >
                              {labels.external}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <div role="status">
            {items.length === 0 ? (
              <p className="text-text-muted px-5 py-10 text-center text-sm">
                {labels.noResults.replace('{query}', query)}
              </p>
            ) : null}
          </div>

          <div className="border-border text-text-muted flex items-center justify-between gap-4 border-t px-4 py-2.5 text-xs">
            <span>{labels.navigateHint}</span>
            <span>{labels.selectHint}</span>
            <span>{labels.closeHint}</span>
          </div>
        </Dialog>
      );
    };
  }
);
