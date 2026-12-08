// app/ui/admin/empty-state.jsx
// Zero-data state of lists and panels: the markup and class strings of
// app/components/admin/empty-state.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   icon?: import('remix/component').Component<any>,
 *   title: import('remix/component').RemixNode,
 *   description?: import('remix/component').RemixNode,
 *   action?: import('remix/component').RemixNode,
 *   className?: string,
 * }>} handle `icon` is a kit icon (`#/ui/public/icons/outline-24`)
 */
export function EmptyState(handle) {
  return () => {
    const { icon: Icon, title, description, action, className } = handle.props;
    return (
      <div
        className={cx(
          'border-border bg-surface flex flex-col items-center rounded-xl border px-6 py-12 text-center',
          className
        )}
      >
        {Icon ? (
          <span className="bg-surface-2 text-text-muted mb-4 flex h-12 w-12 items-center justify-center rounded-full">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
        ) : null}
        <h3 className="text-text text-sm font-semibold">{title}</h3>
        {description ? (
          <p className="text-text-muted mt-1 max-w-sm text-sm">{description}</p>
        ) : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    );
  };
}
