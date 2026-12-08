// app/ui/admin/public/auto-submit-select.jsx
// A select that submits its form as soon as an option is picked (React:
// `onChange={(event) => event.currentTarget.form.requestSubmit()}`), like
// the admin locale switcher of the settings.

import { clientEntry, on } from 'remix/component';

/**
 * @param {import('remix/component').Handle<{
 *   id?: string,
 *   name: string,
 *   value: string,
 *   options: Array<{ value: string, label: string }>,
 *   className?: string,
 *   describedBy?: string,
 *   ariaLabel?: string,
 *   form?: string,
 * }>} handle `form`: the id of the form to submit, when the select sits
 *   outside it
 */
export const AutoSubmitSelect = clientEntry(
  import.meta.url,
  function AutoSubmitSelect(handle) {
    return () => {
      const {
        id,
        name,
        value,
        options,
        className,
        describedBy,
        ariaLabel,
        form,
      } = handle.props;
      return (
        <select
          id={id}
          name={name}
          form={form}
          aria-label={ariaLabel}
          aria-describedby={describedBy}
          defaultValue={value}
          className={className}
          mix={on('change', (event) =>
            event.currentTarget.form?.requestSubmit()
          )}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    };
  }
);
