// app/ui/admin/public/customer-picker.jsx
// Adds a customer to a group or company: the customer field, a combobox
// that searches `/admin/customers/search` as you type, and the submit
// button, enabled once a customer is picked. The markup and classes of the
// React `CustomerMemberCombobox` (Headless UI combobox) and the form's
// `ButtonSubmit`.
//
// `@remix-run/ui/combobox` filters options it already has and closes when
// nothing matches, so it cannot show server results with "Searching…" and
// "No customers" rows; this island implements the ARIA combobox pattern
// itself.

import { clientEntry, on, ref } from 'remix/component';

import { controlClassName, Field } from '#/ui/public/form.jsx';
import { CheckIcon, ChevronUpDownIcon } from '#/ui/public/icons/solid-20.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_LIMIT = 20;

/**
 * @typedef {{ id: string, email: string, name?: string | null }} CustomerRow
 * @typedef {{ id: string, label: string, description?: string }} Option
 */

/**
 * @param {CustomerRow} customer
 * @returns {Option}
 */
function toOption(customer) {
  const email = customer.email ?? '';
  const name = customer.name?.trim() || '';
  if (name && name !== email) {
    return { id: customer.id, label: name, description: email };
  }
  return { id: customer.id, label: email || customer.id };
}

/**
 * @param {import('remix/component').Handle<{
 *   id: string,
 *   name?: string,
 *   label: string,
 *   searchHref: string,
 *   excludeIds?: string[],
 *   placeholder?: string,
 *   emptyMessage: string,
 *   loadingMessage: string,
 *   submitLabel: string,
 * }>} handle `searchHref`: the customer search endpoint
 *   (`/admin/customers/search`); `excludeIds`: customers to leave out (the
 *   current members)
 */
export const CustomerPicker = clientEntry(
  import.meta.url,
  function CustomerPicker(handle) {
    let open = false;
    let hasOpened = false;
    let loading = false;
    let query = '';
    /** @type {Option | null} */
    let selected = null;
    /** @type {Option[]} */
    let options = [];
    let highlighted = -1;
    /** @type {string | null} */
    let excludeKey = null;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    /** @type {AbortController | null} */
    let request = null;
    /** @type {HTMLInputElement | null} */
    let input = null;
    /** @type {HTMLElement | null} */
    let root = null;

    function excludeIds() {
      return (handle.props.excludeIds ?? []).filter(Boolean);
    }

    // React's `useEffect` on [query, hasOpened, excludeKey]: once opened,
    // every query change searches again after a pause.
    function search() {
      if (!hasOpened) return;
      loading = true;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        request?.abort();
        const controller = new AbortController();
        request = controller;
        const url = new URL(handle.props.searchHref, window.location.href);
        url.searchParams.set('limit', String(SEARCH_LIMIT));
        if (query.trim()) url.searchParams.set('q', query.trim());
        for (const id of excludeIds()) url.searchParams.append('exclude', id);
        try {
          const response = await fetch(url, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          const data = response.ok ? await response.json() : null;
          if (controller.signal.aborted) return;
          options = Array.isArray(data?.customers)
            ? data.customers.map(toOption)
            : [];
        } catch {
          if (controller.signal.aborted) return;
          options = [];
        }
        loading = false;
        highlighted = options.length > 0 ? 0 : -1;
        handle.update();
      }, SEARCH_DEBOUNCE_MS);
    }

    function markOpened() {
      if (hasOpened) return;
      hasOpened = true;
      search();
      handle.update();
    }

    /** @param {boolean} next */
    function setOpen(next) {
      if (next) markOpened();
      if (open === next) return;
      open = next;
      if (!open) {
        // Headless UI: closing clears the query and shows the selection.
        if (query) {
          query = '';
          search();
        }
        if (input) input.value = selected?.label ?? '';
      } else {
        highlighted = selected
          ? Math.max(
              0,
              options.findIndex((option) => option.id === selected?.id)
            )
          : options.length > 0
            ? 0
            : -1;
      }
      handle.update();
    }

    /** @param {Option} option */
    function choose(option) {
      selected = option;
      setOpen(false);
      if (input) input.value = option.label;
      handle.update();
    }

    handle.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      request?.abort();
    });

    handle.queueTask(() => {
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (
            open &&
            root &&
            !root.contains(/** @type {Node} */ (event.target))
          )
            setOpen(false);
        },
        { signal: handle.signal }
      );
    });

    return () => {
      const {
        id,
        name = 'customerId',
        label,
        placeholder = '',
        emptyMessage,
        loadingMessage,
        submitLabel,
      } = handle.props;

      // New members (after an add) reset the picker, as React's `key` did.
      const key = excludeIds().slice().sort().join(',');
      if (excludeKey !== null && key !== excludeKey) {
        selected = null;
        query = '';
        options = [];
        open = false;
        hasOpened = false;
        loading = false;
        if (input) input.value = '';
      }
      excludeKey = key;

      const listId = `${id}-options`;
      const showOptions = options.length > 0;
      const busy = hasOpened && loading;
      const showEmpty = !busy && !showOptions;
      const activeId =
        open && highlighted >= 0 && options[highlighted]
          ? `${id}-option-${options[highlighted].id}`
          : undefined;

      return (
        <>
          <Field label={label} htmlFor={id} className="min-w-0 flex-1">
            <div
              className="relative"
              mix={ref((node) => {
                root = node;
              })}
            >
              <input type="hidden" name={name} value={selected?.id ?? ''} />
              <div className="relative">
                <input
                  id={id}
                  role="combobox"
                  aria-expanded={open ? 'true' : 'false'}
                  aria-controls={open ? listId : undefined}
                  aria-autocomplete="list"
                  aria-activedescendant={activeId}
                  autoComplete="off"
                  placeholder={placeholder}
                  className={controlClassName('pr-10')}
                  mix={[
                    ref((node) => {
                      input = node;
                    }),
                    on('focus', markOpened),
                    on('click', markOpened),
                    on('input', (event) => {
                      // The committed value stays until another option is
                      // picked; closing shows its label again (Headless UI).
                      query = event.currentTarget.value;
                      search();
                      setOpen(true);
                      handle.update();
                    }),
                    on('keydown', (event) => {
                      if (
                        event.key === 'ArrowDown' ||
                        event.key === 'ArrowUp'
                      ) {
                        event.preventDefault();
                        if (!open) {
                          setOpen(true);
                          return;
                        }
                        if (options.length === 0) return;
                        const step = event.key === 'ArrowDown' ? 1 : -1;
                        highlighted = Math.min(
                          options.length - 1,
                          Math.max(0, highlighted + step)
                        );
                        handle.update();
                      } else if (event.key === 'Enter' && open) {
                        event.preventDefault();
                        const option = options[highlighted];
                        if (option) choose(option);
                        else setOpen(false);
                      } else if (event.key === 'Escape' && open) {
                        event.preventDefault();
                        setOpen(false);
                      } else if (event.key === 'Tab') {
                        setOpen(false);
                      }
                    }),
                  ]}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={label}
                  aria-expanded={open ? 'true' : 'false'}
                  className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-2 focus:outline-hidden"
                  mix={on('click', () => {
                    setOpen(!open);
                    input?.focus();
                  })}
                >
                  <ChevronUpDownIcon
                    className="text-text-muted size-5"
                    aria-hidden="true"
                  />
                </button>

                <div role="status" className="sr-only">
                  {!open || showOptions
                    ? ''
                    : busy
                      ? loadingMessage
                      : emptyMessage}
                </div>
                {open ? (
                  <div
                    id={listId}
                    role="listbox"
                    aria-label={label}
                    className="border-border bg-surface absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-md border py-1 text-sm shadow-lg outline-none"
                  >
                    {busy && !showOptions ? (
                      <div
                        aria-hidden="true"
                        className="text-text-muted px-3 py-2"
                      >
                        {loadingMessage}
                      </div>
                    ) : null}
                    {showEmpty ? (
                      <div
                        aria-hidden="true"
                        className="text-text-muted px-3 py-2"
                      >
                        {emptyMessage}
                      </div>
                    ) : null}
                    {options.map((option, index) => (
                      <div
                        key={option.id}
                        id={`${id}-option-${option.id}`}
                        role="option"
                        aria-selected={
                          selected?.id === option.id ? 'true' : 'false'
                        }
                        data-highlighted={
                          index === highlighted ? 'true' : 'false'
                        }
                        className="text-text data-[highlighted=true]:bg-accent data-[highlighted=true]:text-accent-fg group relative cursor-default py-2 pr-9 pl-3 select-none data-[highlighted=true]:outline-hidden"
                        mix={[
                          // Keep focus in the input while picking.
                          on('mousedown', (event) => event.preventDefault()),
                          on('pointermove', () => {
                            if (highlighted === index) return;
                            highlighted = index;
                            handle.update();
                          }),
                          on('click', () => choose(option)),
                        ]}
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
                ) : null}
              </div>
            </div>
          </Field>
          <PendingButton disabled={!selected}>{submitLabel}</PendingButton>
        </>
      );
    };
  }
);
