// app/ui/admin/public/menu-items.jsx
// The items of the menu editor (React: the /admin/menus route's item state
// and `SortableList`, same markup and classes): one card per item with its
// label, custom URL, page and category, reordered by drag or keyboard, and
// "Add item". Fields are posted as `items[<index>][…]` in the shown order,
// with `itemCount`.

import { clientEntry, on, ref } from 'remix/component';

import { cx } from '#/ui/public/cx.js';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { Bars3Icon } from '#/ui/public/icons/outline-24.js';
import { createSortable } from '#/ui/public/sortable.js';

/**
 * @typedef {{
 *   clientId: string,
 *   label: string,
 *   url?: string | null,
 *   pageId?: string | null,
 *   categoryId?: string | null,
 *   openInNew?: boolean,
 * }} MenuItem
 */

/**
 * @param {Array<Omit<MenuItem, 'clientId'> & { clientId?: string }>} items
 * @returns {MenuItem[]}
 */
function withClientIds(items) {
  return items.map((item, index) => ({
    ...item,
    clientId: item.clientId ?? `item-${index}`,
  }));
}

/**
 * @param {import('remix/component').Handle<{
 *   handle: string,
 *   items: Array<Omit<MenuItem, 'clientId'>>,
 *   pages: Array<{ id: string, title: string }>,
 *   categories: Array<{ id: string, title: string }>,
 *   labels: {
 *     item: string,
 *     label: string,
 *     customUrl: string,
 *     urlPlaceholder: string,
 *     linkToPage: string,
 *     linkToCategory: string,
 *     openInNewTab: string,
 *     remove: string,
 *     addItem: string,
 *     sortable: import('#/ui/public/sortable.js').SortableLabels,
 *   },
 * }>} handle `labels.item` has an `{index}` placeholder; `handle` is the
 *   menu's (another menu starts over with its items)
 */
export const MenuItems = clientEntry(
  import.meta.url,
  function MenuItems(handle) {
    let menuHandle = handle.props.handle;
    let items = withClientIds(handle.props.items);
    let nextId = 0;
    /** @type {HTMLElement | null} */
    let list = null;

    const sortable = createSortable(handle, {
      list: () => list,
      siblings: () => items.map((item) => item.clientId),
      move: (id, index) => {
        const item = items.find((row) => row.clientId === id);
        if (!item) return;
        items = items
          .filter((row) => row.clientId !== id)
          .toSpliced(index, 0, item);
      },
      snapshot: () => items,
      restore: (saved) => {
        items = saved;
      },
      // The order is posted with the form; nothing to save yet.
      commit: () => {},
      label: (id) => {
        const index = items.findIndex((row) => row.clientId === id);
        return (
          items[index]?.label ||
          handle.props.labels.item.replace('{index}', String(index + 1))
        );
      },
      labels: () => handle.props.labels.sortable,
    });

    /**
     * @param {number} index
     * @param {keyof MenuItem} field
     * @param {string | boolean} value
     */
    function update(index, field, value) {
      items = items.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      );
      handle.update();
    }

    return () => {
      const { pages, categories, labels } = handle.props;
      if (handle.props.handle !== menuHandle) {
        menuHandle = handle.props.handle;
        items = withClientIds(handle.props.items);
      }

      return (
        <>
          <input type="hidden" name="itemCount" value={items.length} />

          <ol
            className="space-y-3"
            mix={ref((node) => {
              list = node;
            })}
          >
            {items.map((item, index) => (
              <li
                key={item.clientId}
                data-sortable-row={item.clientId}
                className={cx(
                  'list-none',
                  sortable.active() === item.clientId && 'opacity-50'
                )}
              >
                <div className="border-border grid gap-3 rounded-md border p-4 md:grid-cols-2">
                  <div className="flex items-start md:col-span-2">
                    <button
                      type="button"
                      data-sortable-grip={item.clientId}
                      title={labels.sortable.grip}
                      aria-label={sortable.gripLabel(item.clientId)}
                      aria-pressed={
                        sortable.active() === item.clientId ? 'true' : 'false'
                      }
                      className="text-text-muted hover:text-text mr-2 shrink-0 cursor-grab touch-none rounded p-1 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
                      mix={sortable.grip(item.clientId)}
                    >
                      <Bars3Icon className="h-4 w-4" />
                    </button>
                    <span className="text-text-muted text-xs font-medium">
                      {labels.item.replace('{index}', String(index + 1))}
                    </span>
                  </div>
                  <input
                    type="hidden"
                    name={`items[${index}][position]`}
                    value={index}
                  />
                  <Field
                    label={labels.label}
                    htmlFor={`item-label-${item.clientId}`}
                  >
                    <Input
                      id={`item-label-${item.clientId}`}
                      name={`items[${index}][label]`}
                      value={item.label}
                      mix={on('input', (event) =>
                        update(index, 'label', event.currentTarget.value)
                      )}
                    />
                  </Field>
                  <Field
                    label={labels.customUrl}
                    htmlFor={`item-url-${item.clientId}`}
                  >
                    <Input
                      id={`item-url-${item.clientId}`}
                      name={`items[${index}][url]`}
                      value={item.url ?? ''}
                      placeholder={labels.urlPlaceholder}
                      mix={on('input', (event) =>
                        update(index, 'url', event.currentTarget.value)
                      )}
                    />
                  </Field>
                  <Field
                    label={labels.linkToPage}
                    htmlFor={`item-page-${item.clientId}`}
                  >
                    <Select
                      id={`item-page-${item.clientId}`}
                      name={`items[${index}][pageId]`}
                      value={item.pageId ?? ''}
                      mix={on('change', (event) =>
                        update(index, 'pageId', event.currentTarget.value)
                      )}
                    >
                      <option value="">—</option>
                      {pages.map((page) => (
                        <option key={page.id} value={page.id}>
                          {page.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label={labels.linkToCategory}
                    htmlFor={`item-category-${item.clientId}`}
                  >
                    <Select
                      id={`item-category-${item.clientId}`}
                      name={`items[${index}][categoryId]`}
                      value={item.categoryId ?? ''}
                      mix={on('change', (event) =>
                        update(index, 'categoryId', event.currentTarget.value)
                      )}
                    >
                      <option value="">—</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="flex items-end justify-between md:col-span-2">
                    <label className="text-text flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name={`items[${index}][openInNew]`}
                        checked={Boolean(item.openInNew)}
                        mix={on('change', (event) =>
                          update(
                            index,
                            'openInNew',
                            event.currentTarget.checked
                          )
                        )}
                      />
                      {labels.openInNewTab}
                    </label>
                    <button
                      type="button"
                      className="text-danger text-sm hover:underline"
                      mix={on('click', () => {
                        items = items.filter((_, i) => i !== index);
                        handle.update();
                      })}
                    >
                      {labels.remove}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <div aria-live="assertive" className="sr-only">
            {sortable.announcement()}
          </div>

          <button
            type="button"
            className="text-accent text-sm font-medium hover:underline"
            mix={on('click', () => {
              items = [
                ...items,
                {
                  clientId: `new-${nextId++}`,
                  label: '',
                  url: '',
                  pageId: '',
                  categoryId: '',
                  openInNew: false,
                },
              ];
              handle.update();
            })}
          >
            {labels.addItem}
          </button>
        </>
      );
    };
  }
);
