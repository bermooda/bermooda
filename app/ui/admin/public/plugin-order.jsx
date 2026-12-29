// app/ui/admin/public/plugin-order.jsx
// The block order of the plugins page (React: `BlockOrderTab` with
// `SortableList`, same markup and classes): one row per plugin, reordered by
// dragging its grip or with the keyboard. A drop posts the new order
// (`intent` = `reorder`, `order` = JSON ids) through a hidden form, and the
// page comes back with the saved order.

import { clientEntry, ref } from 'remix/component';

import { Badge } from '#/ui/admin/public/badge.jsx';
import { cx } from '#/ui/public/cx.js';
import { Bars3Icon } from '#/ui/public/icons/outline-24.js';
import { createSortable } from '#/ui/public/sortable.js';

/**
 * @param {import('remix/component').Handle<{
 *   plugins: Array<{ id: string, title: string }>,
 *   enabledPlugins: string[],
 *   labels: {
 *     enabled: string,
 *     sortable: import('#/ui/public/sortable.js').SortableLabels,
 *   },
 * }>} handle `plugins` in the saved order
 */
export const PluginOrder = clientEntry(
  import.meta.url,
  function PluginOrder(handle) {
    let serverPlugins = handle.props.plugins;
    let plugins = serverPlugins;
    let reordering = false;
    /** @type {HTMLElement | null} */
    let list = null;
    /** @type {HTMLFormElement | null} */
    let reorderForm = null;

    const sortable = createSortable(handle, {
      list: () => list,
      siblings: () => plugins.map((plugin) => plugin.id),
      move: (id, index) => {
        const plugin = plugins.find((row) => row.id === id);
        if (!plugin) return;
        plugins = plugins
          .filter((row) => row.id !== id)
          .toSpliced(index, 0, plugin);
      },
      snapshot: () => plugins,
      restore: (saved) => {
        plugins = saved;
      },
      commit: () => {
        reordering = true;
        handle.update();
        handle.queueTask(() => reorderForm?.requestSubmit());
      },
      label: (id) => plugins.find((row) => row.id === id)?.title ?? id,
      labels: () => handle.props.labels.sortable,
      disabled: () => reordering,
    });

    return () => {
      const { enabledPlugins, labels } = handle.props;
      // The page came back (after the reorder): show the saved order.
      if (handle.props.plugins !== serverPlugins) {
        serverPlugins = handle.props.plugins;
        plugins = serverPlugins;
        reordering = false;
      }

      return (
        <>
          <ol
            className="space-y-2"
            mix={ref((node) => {
              list = node;
            })}
          >
            {plugins.map((manifest) => {
              const dragging = sortable.active() === manifest.id;
              return (
                <li
                  key={manifest.id}
                  data-sortable-row={manifest.id}
                  className={cx('list-none', dragging && 'opacity-50')}
                >
                  <div
                    className={`border-border bg-surface flex items-center gap-3 rounded-lg border px-4 py-3${dragging || reordering ? ' opacity-60' : ''}`}
                  >
                    <button
                      type="button"
                      data-sortable-grip={manifest.id}
                      disabled={reordering}
                      title={labels.sortable.grip}
                      aria-label={sortable.gripLabel(manifest.id)}
                      aria-pressed={dragging ? 'true' : 'false'}
                      className="text-text-muted hover:text-text shrink-0 cursor-grab touch-none rounded p-1 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
                      mix={sortable.grip(manifest.id)}
                    >
                      <Bars3Icon className="h-4 w-4" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-text truncate text-sm font-medium">
                          {manifest.title}
                        </span>
                        {enabledPlugins.includes(manifest.id) && (
                          <Badge tone="success">{labels.enabled}</Badge>
                        )}
                      </div>
                      <p className="text-text-muted truncate font-mono text-xs">
                        {manifest.id}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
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
              name="order"
              value={JSON.stringify(plugins.map((plugin) => plugin.id))}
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
