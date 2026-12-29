// app/ui/admin/public/product-options.jsx
// The options of the product editor (React: `OptionsEditor` in
// `ProductEditor`, same markup and classes): one card per option with its
// name and values, "Add value" and "Add option". Fields are posted as
// `option[<id>][id|name]`, `optionValue[<id>][<index>]` and
// `optionValueId[<id>][<index>]`; new options and values get `new-…` ids.

import { clientEntry, on } from 'remix/component';

import { Input } from '#/ui/public/form.jsx';
import {
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   position: number,
 *   values: Array<{ id: string, value: string }>,
 * }} ProductOption
 */

let sequence = 0;

/** A client id for a new option or value (React: `new-${Date.now()}`). */
function newId() {
  sequence += 1;
  return `new-${Date.now()}-${sequence}`;
}

/**
 * @param {import('remix/component').Handle<{
 *   options: ProductOption[],
 *   labels: {
 *     optionNamePlaceholder: string,
 *     removeOption: string,
 *     valuePlaceholder: string,
 *     removeValue: string,
 *     addValue: string,
 *     addOption: string,
 *   },
 * }>} handle `options` from the server; a page with other options (after a
 *   save) starts over with them
 */
export const ProductOptions = clientEntry(
  import.meta.url,
  function ProductOptions(handle) {
    let serverOptions = JSON.stringify(handle.props.options);
    /** @type {ProductOption[]} */
    let options = handle.props.options;

    /** @param {(options: ProductOption[]) => ProductOption[]} change */
    function set(change) {
      options = change(options);
      handle.update();
    }

    /**
     * @param {string} optionId
     * @param {(option: ProductOption) => ProductOption} change
     */
    function setOption(optionId, change) {
      set((prev) => prev.map((o) => (o.id === optionId ? change(o) : o)));
    }

    return () => {
      const { labels } = handle.props;
      if (JSON.stringify(handle.props.options) !== serverOptions) {
        serverOptions = JSON.stringify(handle.props.options);
        options = handle.props.options;
      }

      return (
        <div className="space-y-3">
          {options.map((opt) => (
            <div
              key={opt.id}
              className="bg-surface-2/50 border-border rounded-lg border p-4"
            >
              <input
                type="hidden"
                name={`option[${opt.id}][id]`}
                value={opt.id}
              />
              <div className="flex items-center gap-3">
                <Input
                  name={`option[${opt.id}][name]`}
                  value={opt.name}
                  aria-label={labels.optionNamePlaceholder}
                  placeholder={labels.optionNamePlaceholder}
                  className="flex-1"
                  mix={on('input', (event) => {
                    const name = event.currentTarget.value;
                    setOption(opt.id, (o) => ({ ...o, name }));
                  })}
                />
                <button
                  type="button"
                  className="text-text-muted hover:bg-danger/10 hover:text-danger rounded-md p-2 transition-colors"
                  aria-label={`${labels.removeOption} ${opt.name}`.trim()}
                  mix={on('click', () =>
                    set((prev) => prev.filter((o) => o.id !== opt.id))
                  )}
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-2">
                {opt.values.map((val, vi) => (
                  <div key={val.id} className="flex items-center gap-2">
                    <input
                      type="hidden"
                      name={`optionValueId[${opt.id}][${vi}]`}
                      value={val.id}
                    />
                    <Input
                      name={`optionValue[${opt.id}][${vi}]`}
                      value={val.value}
                      aria-label={labels.valuePlaceholder}
                      placeholder={labels.valuePlaceholder}
                      className="flex-1"
                      mix={on('input', (event) => {
                        const value = event.currentTarget.value;
                        setOption(opt.id, (o) => ({
                          ...o,
                          values: o.values.map((v) =>
                            v.id === val.id ? { ...v, value } : v
                          ),
                        }));
                      })}
                    />
                    <button
                      type="button"
                      className="text-text-muted hover:bg-danger/10 hover:text-danger rounded-md p-2 transition-colors"
                      aria-label={`${labels.removeValue} ${val.value}`.trim()}
                      mix={on('click', () =>
                        setOption(opt.id, (o) => ({
                          ...o,
                          values: o.values.filter((v) => v.id !== val.id),
                        }))
                      )}
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="text-accent hover:text-accent-hover inline-flex items-center gap-1 text-xs font-medium transition-colors"
                  mix={on('click', () =>
                    setOption(opt.id, (o) => ({
                      ...o,
                      values: [...o.values, { id: newId(), value: '' }],
                    }))
                  )}
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  {labels.addValue}
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            className="text-accent hover:text-accent-hover border-border hover:border-accent/40 inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-sm font-medium transition-colors"
            mix={on('click', () =>
              set((prev) => [
                ...prev,
                { id: newId(), name: '', position: prev.length, values: [] },
              ])
            )}
          >
            <PlusIcon className="h-4 w-4" />
            {labels.addOption}
          </button>
        </div>
      );
    };
  }
);
