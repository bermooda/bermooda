// app/ui/public/toast.jsx
// Toast notifications over @remix-run/ui/toast. One manager per page: any
// island calls `showToast()`, and the `Toaster` island renders them. The
// server can hand toasts to `Toaster` (`toasts` prop), e.g. the success or
// error message of a form action (React: `useToaster(actionData)`).

import * as toast from '@remix-run/ui/toast';
import { clientEntry } from 'remix/component';

import { cx } from '#/ui/public/cx.js';
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  XMarkIcon,
} from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {object} ToastData
 * @property {'success' | 'error' | 'info'} [type]
 */

/**
 * @typedef {object} ToastOptions
 * @property {string} title
 * @property {string} [description]
 * @property {'success' | 'error' | 'info'} [type]
 * @property {number} [timeout] milliseconds; default 5000, 0 keeps it open
 * @property {string} [id] reusing an id replaces that toast
 */

/** @type {toast.ToastManager<ToastData>} */
const manager = toast.createToastManager();

const DEFAULT_TIMEOUT = 5000;

/**
 * Shows a toast (in the browser; on the server it does nothing visible).
 *
 * @param {ToastOptions} options
 * @returns {string} the toast id
 */
export function showToast({
  title,
  description,
  type = 'info',
  timeout = DEFAULT_TIMEOUT,
  id,
}) {
  return manager.add({
    id,
    title,
    description,
    data: { type },
    timeout: timeout || undefined,
  });
}

const ICONS = {
  success: <CheckCircleIcon className="text-success size-5 shrink-0" />,
  error: <ExclamationCircleIcon className="text-danger size-5 shrink-0" />,
  info: null,
};

/**
 * Renders the page's toasts in the bottom-right corner. Render it once per
 * page, after the content.
 *
 * @param {import('remix/component').Handle<{
 *   label: string,
 *   dismissLabel: string,
 *   toasts?: ToastOptions[],
 * }>} handle `label`: the region's accessible name (e.g. "Notifications");
 *   `toasts`: shown once the page hydrates
 */
export const Toaster = clientEntry(import.meta.url, function Toaster(handle) {
  handle.queueTask(() => {
    for (const options of handle.props.toasts ?? []) showToast(options);
  });

  return () => (
    <toast.Context manager={manager} limit={3}>
      {(items) => (
        <section
          className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
          mix={toast.root({ label: handle.props.label })}
        >
          {items.map((item) => (
            <toast.ItemContext key={item.id} value={item.id}>
              <article
                className="border-border bg-surface text-text pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg data-limited:hidden"
                mix={toast.item()}
              >
                {ICONS[item.data?.type ?? 'info']}
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-medium" mix={toast.title()}>
                    {item.title}
                  </h2>
                  {item.description ? (
                    <p
                      className="text-text-muted mt-1 text-sm"
                      mix={toast.description()}
                    >
                      {item.description}
                    </p>
                  ) : null}
                </div>
                <button
                  aria-label={handle.props.dismissLabel}
                  className={cx(
                    'text-text-muted hover:text-text -m-1 rounded p-1'
                  )}
                  mix={toast.close()}
                >
                  <XMarkIcon className="size-4" />
                </button>
              </article>
            </toast.ItemContext>
          ))}
        </section>
      )}
    </toast.Context>
  );
});
