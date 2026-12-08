// app/ui/admin/public/confirm-button.jsx
// A submit button that asks the browser's `confirm()` first, as the React
// admin's `onClick={(e) => { if (!confirm(…)) e.preventDefault(); }}` did.
// Without JavaScript it submits directly.

import { clientEntry, on } from 'remix/component';

/**
 * @param {import('remix/component').Handle<{
 *   message: string,
 *   className?: string,
 *   title?: string,
 *   name?: string,
 *   value?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export const ConfirmButton = clientEntry(
  import.meta.url,
  function ConfirmButton(handle) {
    return () => {
      const { message, className, title, name, value, children } = handle.props;
      return (
        <button
          type="submit"
          className={className}
          title={title}
          name={name}
          value={value}
          mix={on('click', (event) => {
            if (!window.confirm(message)) event.preventDefault();
          })}
        >
          {children}
        </button>
      );
    };
  }
);
