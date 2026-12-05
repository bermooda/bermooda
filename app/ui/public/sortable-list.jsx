// app/ui/public/sortable-list.jsx
// A reorderable list (replaces the @dnd-kit `SortableList`): drag a row by its
// grip, or focus the grip and press Space or Enter to pick the row up, the
// arrow keys to move it, Space or Enter to drop it and Escape to cancel.
// Moves are announced to screen readers.
//
// The order is posted with the surrounding form as one `name` field per row
// (in order), and announced on the list with a bubbling `sortable:reorder`
// event (`event.detail.ids`).

import { clientEntry, on, ref } from 'remix/component';

import { cx } from '#/ui/public/cx';
import { Bars3Icon } from '#/ui/public/icons/outline-24';

export const REORDER_EVENT = 'sortable:reorder';

/**
 * @typedef {object} SortableItem
 * @property {string} id
 * @property {import('remix/component').RemixNode} content the row's markup
 *   (server-rendered; elements may use `css()` but no other mixins)
 */

/**
 * @typedef {object} SortableLabels
 * @property {string} grip accessible name of each grip ("Drag to reorder")
 * @property {string} grabbed "{item} picked up, position {position} of {total}"
 * @property {string} moved "{item} moved to position {position} of {total}"
 * @property {string} dropped "{item} dropped at position {position} of {total}"
 * @property {string} cancelled "Reorder cancelled, {item} returned to position {position}"
 */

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
    /** @type {string | null} the row being moved */
    let active = null;
    /** @type {string[] | null} the order before a keyboard move */
    let before = null;
    let announcement = '';
    /** @type {HTMLElement | null} */
    let list = null;

    /**
     * @param {keyof SortableLabels} key
     * @param {string} id
     */
    function announce(key, id) {
      const template = handle.props.labels[key];
      announcement = template
        .replace('{item}', handle.props.itemLabels[id] ?? id)
        .replace('{position}', String(order.indexOf(id) + 1))
        .replace('{total}', String(order.length));
    }

    /**
     * @param {string} id
     * @param {number} index
     */
    function moveTo(id, index) {
      const from = order.indexOf(id);
      const to = Math.max(0, Math.min(order.length - 1, index));
      if (from === to) return false;
      order = order.toSpliced(from, 1).toSpliced(to, 0, id);
      return true;
    }

    function commit() {
      list?.dispatchEvent(
        new CustomEvent(REORDER_EVENT, {
          bubbles: true,
          detail: { ids: [...order] },
        })
      );
    }

    /** @param {string} id */
    function focusGrip(id) {
      handle.queueTask(() => {
        list
          ?.querySelector(`[data-sortable-grip="${CSS.escape(id)}"]`)
          ?.focus();
      });
    }

    /**
     * @param {KeyboardEvent} event
     * @param {string} id
     */
    function onKeyDown(event, id) {
      if (handle.props.disabled) return;
      const key = event.key;
      if (active !== id) {
        if (key !== ' ' && key !== 'Enter') return;
        event.preventDefault();
        active = id;
        before = [...order];
        announce('grabbed', id);
        handle.update();
        return;
      }
      if (key === ' ' || key === 'Enter') {
        event.preventDefault();
        active = null;
        const changed = before?.join() !== order.join();
        before = null;
        announce('dropped', id);
        handle.update();
        if (changed) commit();
      } else if (key === 'Escape') {
        event.preventDefault();
        if (before) order = before;
        before = null;
        active = null;
        announce('cancelled', id);
        handle.update();
        focusGrip(id);
      } else if (key === 'ArrowUp' || key === 'ArrowDown') {
        event.preventDefault();
        const delta = key === 'ArrowUp' ? -1 : 1;
        if (moveTo(id, order.indexOf(id) + delta)) {
          announce('moved', id);
          handle.update();
          focusGrip(id);
        }
      }
    }

    /**
     * Pointer drag: the row follows the pointer's position among the rows'
     * vertical midpoints.
     *
     * @param {PointerEvent} event
     * @param {string} id
     */
    function onPointerDown(event, id) {
      if (handle.props.disabled || event.button !== 0 || !list) return;
      event.preventDefault();
      const grip = /** @type {HTMLElement} */ (event.currentTarget);
      grip.setPointerCapture(event.pointerId);
      const start = [...order];
      active = id;
      handle.update();

      /** @param {PointerEvent} move */
      const onMove = (move) => {
        const rows = [...list.querySelectorAll('[data-sortable-row]')];
        let index = rows.length - 1;
        for (let i = 0; i < rows.length; i++) {
          const rect = rows[i].getBoundingClientRect();
          if (move.clientY < rect.top + rect.height / 2) {
            index = i;
            break;
          }
        }
        if (moveTo(id, index)) handle.update();
      };
      const onUp = () => {
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onUp);
        active = null;
        handle.update();
        if (start.join() !== order.join()) {
          announce('dropped', id);
          commit();
        }
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
      grip.addEventListener('pointercancel', onUp);
    }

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
                data-dragging={active === id ? '' : undefined}
                className={cx(itemClassName, active === id && 'opacity-50')}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-sortable-grip={id}
                    disabled={disabled}
                    title={labels.grip}
                    aria-label={labels.grip}
                    aria-pressed={active === id ? 'true' : 'false'}
                    className="text-text-muted hover:text-text cursor-grab touch-none rounded p-1 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
                    mix={[
                      on('keydown', (event) => onKeyDown(event, id)),
                      on('pointerdown', (event) => onPointerDown(event, id)),
                    ]}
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
            {announcement}
          </div>
        </div>
      );
    };
  }
);
