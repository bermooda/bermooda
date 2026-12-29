// app/ui/admin/search-field.jsx
// Search input of admin lists: the markup and class strings of
// app/components/admin/search-field.jsx, unchanged (a GET form).

import { cx } from '#/ui/public/cx.js';
import { controlClassName } from '#/ui/public/form.jsx';
import { MagnifyingGlassIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   name?: string,
 *   defaultValue?: string,
 *   placeholder: string,
 *   className?: string,
 *   formClassName?: string,
 *   hiddenFields?: Record<string, string>,
 * }>} handle `hiddenFields` are submitted with the search (e.g. a status
 *   filter)
 */
export function SearchField(handle) {
  return () => {
    const {
      name = 'q',
      defaultValue = '',
      placeholder,
      className,
      formClassName,
      hiddenFields = {},
    } = handle.props;
    return (
      <form method="get" className={cx('relative', formClassName)}>
        {Object.entries(hiddenFields).map(([fieldName, value]) => (
          <input key={fieldName} type="hidden" name={fieldName} value={value} />
        ))}
        <MagnifyingGlassIcon className="text-text-muted pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
        <input
          type="search"
          name={name}
          defaultValue={defaultValue}
          aria-label={placeholder}
          placeholder={placeholder}
          className={controlClassName('w-full', 'pl-9', className)}
        />
      </form>
    );
  };
}
