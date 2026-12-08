// app/ui/admin/public/form-section.jsx
// Two-column form section: title and description left, fields right (port
// of app/components/admin/form-section.jsx, same markup and classes). In
// `public/` so islands can render it too.

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   title: import('remix/component').RemixNode,
 *   description?: import('remix/component').RemixNode,
 *   last?: boolean,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `last` drops the bottom border of the final section
 */
export function FormSection(handle) {
  return () => {
    const { title, description, last = false, children } = handle.props;
    return (
      <div
        className={cx(
          'grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-3',
          !last && 'border-border border-b pb-12'
        )}
      >
        <div>
          <h2 className="text-text text-base/7 font-semibold">{title}</h2>
          {description ? (
            <p className="text-text-muted mt-1 text-sm/6">{description}</p>
          ) : null}
        </div>
        <div className="min-w-0 md:col-span-2">{children}</div>
      </div>
    );
  };
}
