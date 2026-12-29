// app/ui/admin/public/category-tree.jsx
// The category tree of /admin/categories (React: the route's `SortableList`
// with `SortableGrip`, same markup and classes): a row per category,
// indented by depth, reordered among its siblings by drag or keyboard. A
// drop posts the siblings' new order (`intent=reorder`, `parentId`, `order`
// as JSON) and the page comes back with the saved positions; the delete
// button asks `confirm()` first.

import { clientEntry, on, ref } from 'remix/component';

import { Badge } from '#/ui/admin/public/badge.jsx';
import { cx } from '#/ui/public/cx.js';
import {
  Bars3Icon,
  PencilSquareIcon,
  TrashIcon,
} from '#/ui/public/icons/outline-24.js';
import { createSortable } from '#/ui/public/sortable.js';

/**
 * @typedef {{
 *   id: string,
 *   parentId: string | null,
 *   depth: number,
 *   position: number,
 *   childCount: number,
 *   enTitle?: string,
 * }} CategoryNode
 */

/**
 * The flat tree in display order after the siblings under `parentId` took
 * `orderedIds`' order (each node followed by its subtree).
 *
 * @param {CategoryNode[]} tree
 * @param {string | null} parentId
 * @param {string[]} orderedIds
 * @returns {CategoryNode[]}
 */
export function reorderCategoryTree(tree, parentId, orderedIds) {
  const byId = new Map(tree.map((node) => [node.id, node]));
  /** @type {Map<string | null, CategoryNode[]>} */
  const children = new Map();
  for (const node of tree) {
    const key = node.parentId ?? null;
    if (!children.has(key)) children.set(key, []);
    children.get(key)?.push(node);
  }
  children.set(
    parentId,
    orderedIds.map((id) => byId.get(id)).filter((node) => node !== undefined)
  );

  /**
   * @param {string | null} parent
   * @param {number} depth
   * @returns {CategoryNode[]}
   */
  function walk(parent, depth) {
    return (children.get(parent) ?? []).flatMap((node) => [
      { ...node, depth },
      ...walk(node.id, depth + 1),
    ]);
  }
  return walk(null, 0);
}

/**
 * @param {import('remix/component').Handle<{
 *   tree: CategoryNode[],
 *   labels: {
 *     untitled: string,
 *     fallbackName: string,
 *     edit: string,
 *     delete: string,
 *     position: string,
 *     childCount: string,
 *     childCountOne: string,
 *     confirmDelete: string,
 *     confirmDeleteWithChildren: string,
 *     confirmDeleteWithChildrenOne: string,
 *     sortable: import('#/ui/public/sortable.js').SortableLabels,
 *   },
 * }>} handle labels with `{name}`, `{count}` and `{position}` placeholders
 */
export const CategoryTree = clientEntry(
  import.meta.url,
  function CategoryTree(handle) {
    let serverTree = handle.props.tree;
    let tree = serverTree;
    let reordering = false;
    /** @type {{ parentId: string | null, ids: string[] } | null} */
    let pending = null;
    /** @type {HTMLElement | null} */
    let list = null;
    /** @type {HTMLFormElement | null} */
    let reorderForm = null;

    /** @param {string} id */
    function parentOf(id) {
      return tree.find((node) => node.id === id)?.parentId ?? null;
    }

    /** @param {string} id */
    function siblings(id) {
      const parentId = parentOf(id);
      return tree
        .filter((node) => (node.parentId ?? null) === parentId)
        .map((node) => node.id);
    }

    const sortable = createSortable(handle, {
      list: () => list,
      siblings,
      move: (id, index) => {
        const ids = siblings(id).filter((sibling) => sibling !== id);
        ids.splice(index, 0, id);
        tree = reorderCategoryTree(tree, parentOf(id), ids);
      },
      snapshot: () => tree,
      restore: (saved) => {
        tree = saved;
      },
      commit: (id) => {
        pending = { parentId: parentOf(id), ids: siblings(id) };
        reordering = true;
        handle.update();
        handle.queueTask(() => reorderForm?.requestSubmit());
      },
      label: (id) =>
        tree.find((node) => node.id === id)?.enTitle ||
        handle.props.labels.fallbackName,
      labels: () => handle.props.labels.sortable,
      disabled: () => reordering,
    });

    /**
     * @param {string} template
     * @param {Record<string, string | number>} values
     */
    function fill(template, values) {
      return template.replace(/\{(\w+)\}/g, (match, key) =>
        key in values ? String(values[key]) : match
      );
    }

    return () => {
      const { labels } = handle.props;
      // The page came back (after a reorder or delete): show the saved tree.
      if (handle.props.tree !== serverTree) {
        serverTree = handle.props.tree;
        tree = serverTree;
        reordering = false;
        pending = null;
      }

      return (
        <>
          <ul
            className="divide-border divide-y"
            mix={ref((node) => {
              list = node;
            })}
          >
            {tree.map((cat) => {
              const href = `/admin/categories/${cat.id}`;
              const name = cat.enTitle || labels.fallbackName;
              const confirmMessage =
                cat.childCount > 0
                  ? fill(
                      cat.childCount === 1
                        ? labels.confirmDeleteWithChildrenOne
                        : labels.confirmDeleteWithChildren,
                      { name, count: cat.childCount }
                    )
                  : fill(labels.confirmDelete, { name });
              const dragging = sortable.active() === cat.id;
              return (
                <li
                  key={cat.id}
                  data-sortable-row={cat.id}
                  className={cx('list-none', dragging && 'opacity-50')}
                >
                  <div
                    className={cx(
                      'hover:bg-surface-2/50 flex items-center gap-3 px-4 py-3',
                      (reordering || dragging) && 'opacity-60'
                    )}
                    style={{ paddingLeft: `${16 + cat.depth * 24}px` }}
                  >
                    <button
                      type="button"
                      data-sortable-grip={cat.id}
                      disabled={reordering}
                      title={labels.sortable.grip}
                      aria-label={sortable.gripLabel(cat.id)}
                      aria-pressed={dragging ? 'true' : 'false'}
                      className="text-text-muted hover:text-text shrink-0 cursor-grab touch-none rounded p-1 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
                      mix={sortable.grip(cat.id)}
                    >
                      <Bars3Icon className="h-4 w-4" />
                    </button>

                    {cat.depth > 0 ? (
                      <span className="text-text-muted mr-1 shrink-0 select-none">
                        {'└'}
                      </span>
                    ) : null}

                    <a
                      href={href}
                      className="text-text hover:text-accent flex-1 text-sm font-medium"
                    >
                      {cat.enTitle || (
                        <span className="text-text-muted italic">
                          {labels.untitled}
                        </span>
                      )}
                    </a>

                    <span className="bg-surface-2 text-text-muted shrink-0 rounded px-1.5 py-0.5 font-mono text-xs">
                      {fill(labels.position, { position: cat.position })}
                    </span>

                    {cat.childCount > 0 ? (
                      <Badge tone="accent">
                        {fill(
                          cat.childCount === 1
                            ? labels.childCountOne
                            : labels.childCount,
                          { count: cat.childCount }
                        )}
                      </Badge>
                    ) : null}

                    <a
                      href={href}
                      title={labels.edit}
                      aria-label={`${labels.edit}: ${name}`}
                      className="text-text-muted hover:text-text rounded p-1"
                    >
                      <PencilSquareIcon className="h-4 w-4" />
                    </a>

                    <form
                      method="post"
                      mix={on('submit', (event) => {
                        if (!window.confirm(confirmMessage)) {
                          event.preventDefault();
                        }
                      })}
                    >
                      <input type="hidden" name="intent" value="delete" />
                      <input type="hidden" name="id" value={cat.id} />
                      <button
                        type="submit"
                        title={labels.delete}
                        aria-label={`${labels.delete}: ${name}`}
                        className="text-text-muted hover:text-danger rounded p-1"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
          <form
            method="post"
            hidden
            mix={ref((node) => {
              reorderForm = node;
            })}
          >
            <input type="hidden" name="intent" value="reorder" />
            <input
              type="hidden"
              name="parentId"
              value={pending?.parentId ?? ''}
            />
            <input
              type="hidden"
              name="order"
              value={JSON.stringify(pending?.ids ?? [])}
            />
          </form>
          <div aria-live="assertive" className="sr-only">
            {sortable.announcement()}
          </div>
        </>
      );
    };
  }
);
