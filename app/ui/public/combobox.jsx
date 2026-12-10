// app/ui/public/combobox.jsx
// A searchable single-value picker over @remix-run/ui/combobox, with the
// markup and classes of app/components/admin/form/combobox.jsx. Typing
// filters `options` in the browser (by prefix of each option's label or
// `searchValue`s); the committed value is posted under
// `name` like a native field.
//
// Use it inside an island: it filters and opens in the browser only.

import * as combobox from '@remix-run/ui/combobox';
import { ref } from 'remix/component';

import { controlClassName } from '#/ui/public/form.jsx';
import { CheckIcon, ChevronUpDownIcon } from '#/ui/public/icons/solid-20.js';

/**
 * @typedef {object} ComboboxOption
 * @property {string} value
 * @property {string} label
 * @property {string} [description] a second, muted line
 * @property {string | string[]} [searchValue] what typing matches instead of
 *   `label`
 * @property {boolean} [disabled]
 */

/**
 * @typedef {object} ComboboxProps
 * @property {string} [name]
 * @property {string} [id]
 * @property {ComboboxOption[]} options
 * @property {string | null} [defaultValue]
 * @property {string} [placeholder]
 * @property {boolean} [disabled]
 * @property {string} [className]
 */

/**
 * @param {import('remix/component').Handle<ComboboxProps>} handle Listen for
 *   changes on an ancestor with `onComboboxChange`.
 */
export function Combobox(handle) {
  /** @type {HTMLInputElement | null} */
  let input = null;
  // @remix-run/ui (0.15) starts the input text at `defaultValue` itself, not at
  // its option's label: once mounted, show the label.
  handle.queueTask(() => {
    const { options, defaultValue } = handle.props;
    const selected = options.find((option) => option.value === defaultValue);
    if (input && selected) input.value = selected.label;
  });

  return () => {
    const {
      name,
      id,
      options,
      defaultValue = null,
      placeholder = '',
      disabled = false,
      className,
    } = handle.props;
    const selected = options.find((option) => option.value === defaultValue);
    return (
      <div className={className ? `relative ${className}` : 'relative'}>
        <combobox.Context
          name={name}
          defaultValue={defaultValue}
          disabled={disabled}
        >
          <div className="relative">
            <input
              id={id}
              placeholder={placeholder}
              defaultValue={selected?.label}
              className={controlClassName('pr-10')}
              mix={[
                combobox.input(),
                ref((node) => {
                  input = node;
                }),
              ]}
            />
            <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center rounded-r-md px-2">
              <ChevronUpDownIcon
                className="text-text-muted size-5"
                aria-hidden="true"
              />
            </span>
            <combobox.Portal>
              <combobox.PopoverContext>
                <div
                  className="border-border bg-surface max-h-60 overflow-auto rounded-md border py-1 text-sm shadow-lg outline-none"
                  mix={combobox.popover()}
                >
                  <div mix={combobox.list()}>
                    {options.map((option) => (
                      <div
                        key={option.value}
                        className="text-text data-[highlighted=true]:bg-accent data-[highlighted=true]:text-accent-fg group relative cursor-default py-2 pr-9 pl-3 select-none data-[highlighted=true]:outline-hidden"
                        mix={combobox.option({
                          value: option.value,
                          label: option.label,
                          // The value too: the library matches the input text,
                          // which starts as the value, against the search values.
                          searchValue: [
                            ...[option.searchValue ?? option.label].flat(),
                            option.value,
                          ],
                          disabled: option.disabled,
                        })}
                      >
                        <span className="block truncate group-aria-selected:font-semibold">
                          {option.label}
                        </span>
                        {option.description ? (
                          <span className="text-text-muted group-data-[highlighted=true]:text-accent-fg/80 block truncate text-xs">
                            {option.description}
                          </span>
                        ) : null}
                        <span className="text-accent group-data-[highlighted=true]:text-accent-fg absolute inset-y-0 right-0 hidden items-center pr-4 group-aria-selected:flex">
                          <CheckIcon className="size-5" aria-hidden="true" />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </combobox.PopoverContext>
            </combobox.Portal>
          </div>
          {name ? <input type="hidden" mix={combobox.hiddenInput()} /> : null}
        </combobox.Context>
      </div>
    );
  };
}

/** Listens for committed values on an ancestor (`ComboboxChangeEvent`). */
export const onComboboxChange = combobox.onComboboxChange;
