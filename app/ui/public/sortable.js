// app/ui/public/sortable.js
// The reorder behavior behind `SortableList` and the islands that render
// their own sortable rows (category tree, menu items): drag a row by its
// grip, or focus the grip and press Space or Enter to pick the row up, the
// arrow keys to move it, Space or Enter to drop it and Escape to cancel.
// Moves are announced to screen readers.
//
// The island owns the order; this helper calls back to move a row among its
// siblings (a group: every row, or the children of one parent in a tree).
// Rows carry `data-sortable-row={id}` and grips `data-sortable-grip={id}`.

import { on } from 'remix/component';

/**
 * @typedef {object} SortableLabels
 * @property {string} grip what the grips do ("Drag to reorder"); with the
 *   row's name it is the accessible name of each grip
 * @property {string} grabbed "{item} picked up, position {position} of {total}"
 * @property {string} moved "{item} moved to position {position} of {total}"
 * @property {string} dropped "{item} dropped at position {position} of {total}"
 * @property {string} cancelled "Reorder cancelled, {item} returned to position {position}"
 */

/**
 * @typedef {object} SortableOptions
 * @property {() => HTMLElement | null} list the element holding the rows
 * @property {(id: string) => string[]} siblings the ids `id` moves among, in
 *   their current order (including `id`)
 * @property {(id: string, index: number) => void} move puts `id` at `index`
 *   among its siblings
 * @property {() => unknown} snapshot the order, to restore on Escape
 * @property {(snapshot: any) => void} restore
 * @property {(id: string) => void} commit a drop changed the order of `id`'s
 *   siblings
 * @property {(id: string) => string} label a row's name for announcements
 * @property {() => SortableLabels} labels
 * @property {() => boolean} [disabled]
 */

/**
 * @param {import('remix/component').Handle<any>} handle the island's handle
 * @param {SortableOptions} options
 */
export function createSortable(handle, options) {
  /** @type {string | null} the row being moved */
  let active = null;
  /** @type {unknown} the order before a keyboard move */
  let before = null;
  /** @type {string | null} siblings before a keyboard move */
  let beforeKey = null;
  let announcement = '';

  /**
   * @param {keyof SortableLabels} key
   * @param {string} id
   */
  function announce(key, id) {
    const siblings = options.siblings(id);
    announcement = options
      .labels()
      [key].replace('{item}', options.label(id))
      .replace('{position}', String(siblings.indexOf(id) + 1))
      .replace('{total}', String(siblings.length));
  }

  /**
   * @param {string} id
   * @param {number} index
   */
  function moveTo(id, index) {
    const siblings = options.siblings(id);
    const from = siblings.indexOf(id);
    const to = Math.max(0, Math.min(siblings.length - 1, index));
    if (from === to) return false;
    options.move(id, to);
    return true;
  }

  /** @param {string} id */
  function focusGrip(id) {
    handle.queueTask(() => {
      /** @type {HTMLElement | null | undefined} */ (
        options
          .list()
          ?.querySelector(`[data-sortable-grip="${CSS.escape(id)}"]`)
      )?.focus();
    });
  }

  /**
   * @param {KeyboardEvent} event
   * @param {string} id
   */
  function onKeyDown(event, id) {
    if (options.disabled?.()) return;
    const key = event.key;
    if (active !== id) {
      if (key !== ' ' && key !== 'Enter') return;
      event.preventDefault();
      active = id;
      before = options.snapshot();
      beforeKey = options.siblings(id).join();
      announce('grabbed', id);
      handle.update();
      return;
    }
    if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      active = null;
      const changed = beforeKey !== options.siblings(id).join();
      before = null;
      announce('dropped', id);
      handle.update();
      if (changed) options.commit(id);
    } else if (key === 'Escape') {
      event.preventDefault();
      if (before !== null) options.restore(before);
      before = null;
      active = null;
      announce('cancelled', id);
      handle.update();
      focusGrip(id);
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      const delta = key === 'ArrowUp' ? -1 : 1;
      if (moveTo(id, options.siblings(id).indexOf(id) + delta)) {
        announce('moved', id);
        handle.update();
        focusGrip(id);
      }
    }
  }

  /**
   * Pointer drag: the row follows the pointer's position among its siblings'
   * vertical midpoints. The listeners sit on the document, not the grip:
   * moving the row moves the grip in the DOM, which ends its pointer capture.
   *
   * @param {PointerEvent} event
   * @param {string} id
   */
  function onPointerDown(event, id) {
    const list = options.list();
    if (options.disabled?.() || event.button !== 0 || !list) return;
    event.preventDefault();
    const doc = list.ownerDocument;
    const pointerId = event.pointerId;
    const start = options.siblings(id).join();
    active = id;
    handle.update();

    /** @param {PointerEvent} move */
    const onMove = (move) => {
      if (move.pointerId !== pointerId) return;
      const siblings = options.siblings(id);
      const rows = siblings
        .map((rowId) =>
          list.querySelector(`[data-sortable-row="${CSS.escape(rowId)}"]`)
        )
        .filter((row) => row !== null);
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
    /** @param {PointerEvent} up */
    const onUp = (up) => {
      if (up.pointerId !== pointerId) return;
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerup', onUp);
      doc.removeEventListener('pointercancel', onUp);
      active = null;
      handle.update();
      if (start !== options.siblings(id).join()) {
        announce('dropped', id);
        options.commit(id);
      }
    };
    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
    doc.addEventListener('pointercancel', onUp);
  }

  return {
    /** The row being moved, if any. */
    active: () => active,
    /** The text for the `aria-live` region. */
    announcement: () => announcement,
    /**
     * The accessible name of a grip: what it does and to which row.
     *
     * @param {string} id
     */
    gripLabel: (id) => `${options.labels().grip}: ${options.label(id)}`,
    /**
     * The grip button's mixins.
     *
     * @param {string} id
     */
    grip: (id) => [
      on('keydown', (/** @type {KeyboardEvent} */ event) =>
        onKeyDown(event, id)
      ),
      on('pointerdown', (/** @type {PointerEvent} */ event) =>
        onPointerDown(event, id)
      ),
    ],
  };
}
