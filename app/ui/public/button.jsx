// app/ui/public/button.jsx
// Buttons and the spinner: the class strings of app/components/ui/button.jsx
// and spinner.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

/** @type {Record<'primary' | 'secondary' | 'ghost' | 'danger', string>} */
const VARIANTS = {
  primary:
    'bg-accent text-accent-fg hover:bg-accent-hover focus-visible:outline-accent',
  secondary:
    'bg-surface text-text border border-border hover:bg-surface-2 focus-visible:outline-accent',
  ghost:
    'bg-transparent text-text hover:bg-surface-2 focus-visible:outline-accent',
  danger:
    'border border-transparent bg-danger text-white dark:text-accent-fg hover:opacity-90 focus-visible:outline-danger',
};

/**
 * The classes of a button, for links and islands that render their own.
 *
 * @param {'primary' | 'secondary' | 'ghost' | 'danger'} [variant]
 * @param {...import('#/ui/public/cx.js').ClassValue} extra
 */
export function buttonClassName(variant = 'secondary', ...extra) {
  return cx(
    'flex items-center justify-center rounded-md px-3 py-1.5 text-sm leading-6 font-semibold shadow-sm transition focus-visible:outline focus-visible:outline-offset-2 disabled:opacity-70',
    VARIANTS[variant] ?? VARIANTS.secondary,
    ...extra
  );
}

/**
 * A button. `variant` defaults to `primary` for submit buttons and
 * `secondary` otherwise; other props are `<button>` attributes.
 *
 * @param {import('remix/component').Handle<{
 *   type?: 'button' | 'submit' | 'reset',
 *   variant?: 'primary' | 'secondary' | 'ghost' | 'danger',
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function Button(handle) {
  return () => {
    const {
      type = 'button',
      variant,
      className,
      children,
      ...rest
    } = handle.props;
    const resolved = variant ?? (type === 'submit' ? 'primary' : 'secondary');
    return (
      <button
        {...rest}
        type={type}
        className={buttonClassName(resolved, className)}
      >
        {children}
      </button>
    );
  };
}

/**
 * The loading spinner.
 *
 * @param {import('remix/component').Handle<{ className?: string }>} handle
 */
export function Spinner(handle) {
  return () => (
    <svg
      className={cx('h-4 w-4 animate-spin', handle.props.className)}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}
