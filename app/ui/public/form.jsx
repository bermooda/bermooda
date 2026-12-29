// app/ui/public/form.jsx
// Form controls of the admin: the markup and class strings of
// app/components/admin/form/{field,input,textarea,select}.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

const CONTROL =
  'bg-surface text-text border-border placeholder:text-text-muted block rounded-md border px-3 py-1.5 text-sm shadow-xs outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-60';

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
 * What a `Field` tells the controls in it.
 *
 * @typedef {object} FieldContext
 * @property {string} [htmlFor] the id of the control the field labels
 * @property {string} [describedBy] the id of the shown error or hint
 * @property {boolean} [invalid] an error is shown
 */

/**
 * The ARIA attributes `Field` gives its control: the error or hint as the
 * description, and `aria-invalid` with an error. Attributes on the control
 * itself win.
 *
 * @param {import('remix/component').Handle<any>} handle
 * @param {Record<string, unknown>} attributes of the control
 */
function fieldAttributes(handle, attributes) {
  const field = handle.context.get(Field);
  if (!field?.htmlFor || field.htmlFor !== attributes.id) return {};
  return {
    'aria-describedby': field.describedBy,
    'aria-invalid': field.invalid ? 'true' : undefined,
  };
}

/**
 * A label, the control and an error (or hint) under it.
 *
 * With `htmlFor`, the `Input`, `Textarea` or `Select` with that id is
 * labelled and gets the error or hint as its description. Without it the
 * field is a group of controls with their own labels (checkboxes, …), named
 * by `label`. An island in the field does not see it: pass it the ids
 * `<htmlFor>-error` / `<htmlFor>-hint` itself.
 *
 * @param {import('remix/component').Handle<{
 *   label?: import('remix/component').RemixNode,
 *   htmlFor?: string,
 *   hint?: import('remix/component').RemixNode,
 *   error?: import('remix/component').RemixNode,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }, FieldContext>} handle
 */
export function Field(handle) {
  return () => {
    const { label, htmlFor, hint, error, className, children } = handle.props;
    const id = htmlFor ?? handle.id;
    const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
    handle.context.set({ htmlFor, describedBy, invalid: Boolean(error) });

    const labelClass = 'text-text block text-sm/6 font-medium';
    const group = label && !htmlFor;
    return (
      <div
        className={cx('space-y-2', className)}
        role={group ? 'group' : undefined}
        aria-labelledby={group ? `${id}-label` : undefined}
        aria-describedby={group ? describedBy : undefined}
      >
        {group ? (
          <span id={`${id}-label`} className={labelClass}>
            {label}
          </span>
        ) : label ? (
          <label htmlFor={htmlFor} className={labelClass}>
            {label}
          </label>
        ) : null}
        {children}
        {error ? (
          <p id={describedBy} className="text-danger text-sm">
            {error}
          </p>
        ) : hint ? (
          <p id={describedBy} className="text-text-muted text-sm">
            {hint}
          </p>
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
    return (
      <input
        {...fieldAttributes(handle, rest)}
        {...rest}
        className={controlClassName(className)}
      />
    );
  };
}

/**
 * @param {import('remix/component').Handle<{ className?: string, [attribute: string]: unknown }>} handle
 */
export function Textarea(handle) {
  return () => {
    const { className, ...rest } = handle.props;
    return (
      <textarea
        {...fieldAttributes(handle, rest)}
        {...rest}
        className={controlClassName(className)}
      />
    );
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
      <select
        {...fieldAttributes(handle, rest)}
        {...rest}
        className={controlClassName('pr-8', className)}
      >
        {children}
      </select>
    );
  };
}
