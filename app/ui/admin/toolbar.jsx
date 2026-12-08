// app/ui/admin/toolbar.jsx
// The filter and search bar above admin lists: the markup and class strings
// of app/components/admin/toolbar.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function Toolbar(handle) {
  return () => {
    const { className, children } = handle.props;
    return (
      <div
        className={cx(
          'bg-surface flex flex-col gap-3 rounded-t-xl px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:pl-3 sm:pr-5',
          className
        )}
      >
        {children}
      </div>
    );
  };
}

/**
 * Groups related controls inside a `Toolbar`.
 *
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function ToolbarGroup(handle) {
  return () => {
    const { className, children } = handle.props;
    return (
      <div className={cx('flex flex-wrap items-center gap-2', className)}>
        {children}
      </div>
    );
  };
}
