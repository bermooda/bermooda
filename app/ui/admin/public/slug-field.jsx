// app/ui/admin/public/slug-field.jsx
// A URL slug input with a leading "/" (port of
// app/components/admin/slug-field, same markup and classes).

import { Field, Input } from '#/ui/public/form.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   id: string,
 *   name: string,
 *   label?: string,
 *   hint?: string,
 *   defaultValue?: string,
 *   placeholder?: string,
 *   required?: boolean,
 *   disabled?: boolean,
 * }>} handle
 */
export function SlugField(handle) {
  return () => {
    const {
      id,
      name,
      label,
      hint,
      defaultValue,
      placeholder,
      required = false,
      disabled,
    } = handle.props;
    return (
      <Field label={label} htmlFor={id} hint={hint}>
        <div className="relative">
          <span className="text-text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
            /
          </span>
          <Input
            id={id}
            name={name}
            type="text"
            placeholder={placeholder}
            required={required}
            disabled={disabled}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            className="pl-4.5"
            defaultValue={defaultValue ?? ''}
          />
        </div>
      </Field>
    );
  };
}
