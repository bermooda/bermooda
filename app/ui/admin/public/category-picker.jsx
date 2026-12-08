// app/ui/admin/public/category-picker.jsx
// The category checkboxes of the product editor (React: `CategoryPicker` in
// `ProductEditor`, same markup and classes): a checked category's row is
// highlighted. Posted as `categoryIds[]`.

import { clientEntry, on } from 'remix/component';

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   allCategories: Array<{ id: string, title: string }>,
 *   selectedIds: string[],
 *   emptyLabel: string,
 * }>} handle `selectedIds` from the server; a page with another selection
 *   (after a save) starts over with it
 */
export const CategoryPicker = clientEntry(
  import.meta.url,
  function CategoryPicker(handle) {
    let serverSelected = handle.props.selectedIds.join(',');
    let selected = new Set(handle.props.selectedIds);

    return () => {
      const { allCategories, emptyLabel } = handle.props;
      if (handle.props.selectedIds.join(',') !== serverSelected) {
        serverSelected = handle.props.selectedIds.join(',');
        selected = new Set(handle.props.selectedIds);
      }

      return (
        <div className="border-border max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
          {allCategories.length === 0 ? (
            <p className="text-text-muted px-2 py-3 text-sm">{emptyLabel}</p>
          ) : null}
          {allCategories.map((cat) => {
            const checked = selected.has(cat.id);
            return (
              <label
                key={cat.id}
                className={cx(
                  'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition-colors',
                  checked ? 'bg-accent/10' : 'hover:bg-surface-2'
                )}
              >
                <input
                  type="checkbox"
                  name="categoryIds[]"
                  value={cat.id}
                  checked={checked}
                  className="border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded"
                  mix={on('change', () => {
                    selected = new Set(selected);
                    if (selected.has(cat.id)) selected.delete(cat.id);
                    else selected.add(cat.id);
                    handle.update();
                  })}
                />
                <span className="text-text text-sm">{cat.title}</span>
              </label>
            );
          })}
        </div>
      );
    };
  }
);
