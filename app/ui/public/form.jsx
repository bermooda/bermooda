// app/ui/public/form.jsx
// Form controls of the admin: the markup and class strings of
// app/components/admin/form/{field,input,textarea,select}.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

const CONTROL =
  'bg-surface text-text border-border placeholder:text-text-muted/70 block rounded-md border px-3 py-1.5 text-sm shadow-xs outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-60';

const WIDTH_UTILITY = /(^|\s)w-\S+/;

/**
 * The classes of a text control. Full width unless `extra` sets a `w-*`.
 *
 * @param {...import('#/ui/public/cx.js').ClassValue} extra
 */
export function controlClassName(...extra) {
  const rest = cx(...extra);
  return cx(CONTROL, !WIDTH_UTILITY.test(rest) && 'w-full', rest);
}

/**
 * A label, the control and an error (or hint) under it.
 *
 * @param {import('remix/component').Handle<{
 *   label?: import('remix/component').RemixNode,
 *   htmlFor?: string,
 *   hint?: import('remix/component').RemixNode,
 *   error?: import('remix/component').RemixNode,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function Field(handle) {
  return () => {
    const { label, htmlFor, hint, error, className, children } = handle.props;
    return (
      <div className={cx('space-y-2', className)}>
        {label ? (
          <label
            htmlFor={htmlFor}
            className="text-text block text-sm/6 font-medium"
          >
            {label}
          </label>
        ) : null}
        {children}
        {error ? (
          <p className="text-danger text-sm">{error}</p>
        ) : hint ? (
          <p className="text-text-muted text-sm">{hint}</p>
        ) : null}
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{ className?: string, [attribute: string]: unknown }>} handle
 */
export function Input(handle) {
  return () => {
    const { className, ...rest } = handle.props;
    return <input {...rest} className={controlClassName(className)} />;
  };
}

/**
 * @param {import('remix/component').Handle<{ className?: string, [attribute: string]: unknown }>} handle
 */
export function Textarea(handle) {
  return () => {
    const { className, ...rest } = handle.props;
    return <textarea {...rest} className={controlClassName(className)} />;
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function Select(handle) {
  return () => {
    const { className, children, ...rest } = handle.props;
    return (
      <select {...rest} className={controlClassName('pr-8', className)}>
        {children}
      </select>
    );
  };
}
