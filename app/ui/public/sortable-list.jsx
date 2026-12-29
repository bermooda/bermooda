// app/ui/public/sortable-list.jsx
// A reorderable list (replaces the @dnd-kit `SortableList`): drag a row by its
// grip, or focus the grip and press Space or Enter to pick the row up, the
// arrow keys to move it, Space or Enter to drop it and Escape to cancel.
// Moves are announced to screen readers.
//
// The order is posted with the surrounding form as one `name` field per row
// (in order), and announced on the list with a bubbling `sortable:reorder`
// event (`event.detail.ids`).

import { clientEntry, ref } from 'remix/component';

import { cx } from '#/ui/public/cx.js';
import { Bars3Icon } from '#/ui/public/icons/outline-24.js';
import { createSortable } from '#/ui/public/sortable.js';

export const REORDER_EVENT = 'sortable:reorder';

/**
 * @typedef {object} SortableItem
 * @property {string} id
 * @property {import('remix/component').RemixNode} content the row's markup
 *   (server-rendered; elements may use `css()` but no other mixins)
 */

/** @typedef {import('#/ui/public/sortable.js').SortableLabels} SortableLabels */

/**
 * @param {import('remix/component').Handle<{
 *   items: SortableItem[],
 *   itemLabels: Record<string, string>,
 *   labels: SortableLabels,
 *   name?: string,
 *   disabled?: boolean,
 *   as?: 'ol' | 'ul',
 *   className?: string,
 *   itemClassName?: string,
 * }>} handle `itemLabels`: each row's name for announcements, by id
 */
export const SortableList = clientEntry(
  import.meta.url,
  function SortableList(handle) {
    /** @type {string[]} */
    let order = handle.props.items.map((item) => item.id);
    /** @type {HTMLElement | null} */
    let list = null;

    const sortable = createSortable(handle, {
      list: () => list,
      siblings: () => order,
      move: (id, index) => {
        order = order.toSpliced(order.indexOf(id), 1).toSpliced(index, 0, id);
      },
      snapshot: () => [...order],
      restore: (saved) => {
        order = saved;
      },
      commit: () => {
        list?.dispatchEvent(
          new CustomEvent(REORDER_EVENT, {
            bubbles: true,
            detail: { ids: [...order] },
          })
        );
      },
      label: (id) => handle.props.itemLabels[id] ?? id,
      labels: () => handle.props.labels,
      disabled: () => Boolean(handle.props.disabled),
    });

    return () => {
      const {
        items,
        labels,
        name,
        disabled = false,
        as = 'ol',
        className,
        itemClassName,
      } = handle.props;
      const byId = new Map(items.map((item) => [item.id, item]));
      // Rows added or removed by a re-render join or leave the order.
      order = [
        ...order.filter((id) => byId.has(id)),
        ...items.map((item) => item.id).filter((id) => !order.includes(id)),
      ];
      const List = as;

      return (
        <div>
          <List
            className={className}
            mix={ref((node) => {
              list = node;
            })}
          >
            {order.map((id) => (
              <li
                key={id}
                data-sortable-row={id}
                data-dragging={sortable.active() === id ? '' : undefined}
                className={cx(
                  itemClassName,
                  sortable.active() === id && 'opacity-50'
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-sortable-grip={id}
                    disabled={disabled}
                    title={labels.grip}
                    aria-label={sortable.gripLabel(id)}
                    aria-pressed={sortable.active() === id ? 'true' : 'false'}
                    className="text-text-muted hover:text-text cursor-grab touch-none rounded p-1 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
                    mix={sortable.grip(id)}
                  >
                    <Bars3Icon className="h-4 w-4" />
                  </button>
                  <div className="min-w-0 flex-1">{byId.get(id).content}</div>
                </div>
                {name ? <input type="hidden" name={name} value={id} /> : null}
              </li>
            ))}
          </List>
          <div aria-live="assertive" className="sr-only">
            {sortable.announcement()}
          </div>
        </div>
      );
    };
  }
);
