// app/ui/admin/public/confirm-button.jsx
// A submit button that asks the browser's `confirm()` first, as the React
// admin's `onClick={(e) => { if (!confirm(…)) e.preventDefault(); }}` did.
// Without JavaScript it submits directly.
//
// Island children are serialized into the page, and an icon's `unsafeHTML`
// markup does not survive that; pass `icon` for an icon button instead.

import { clientEntry, on } from 'remix/component';

import { TrashIcon } from '#/ui/public/icons/outline-24';

const ICONS = { trash: TrashIcon };

/**
 * @param {import('remix/component').Handle<{
 *   message: string,
 *   className?: string,
 *   title?: string,
 *   name?: string,
 *   value?: string,
 *   icon?: keyof typeof ICONS,
 *   iconClassName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export const ConfirmButton = clientEntry(
  import.meta.url,
  function ConfirmButton(handle) {
    return () => {
      const {
        message,
        className,
        title,
        name,
        value,
        icon,
        iconClassName,
        children,
      } = handle.props;
      const Icon = icon ? ICONS[icon] : null;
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
          {Icon ? <Icon className={iconClassName} /> : null}
          {children}
        </button>
      );
    };
  }
);
