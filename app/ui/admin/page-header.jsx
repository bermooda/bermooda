// app/ui/admin/page-header.jsx
// The admin page top: breadcrumbs, title, subtitle and actions (port of
// app/components/admin/page-header.jsx, same markup and classes).

import { cx } from '#/ui/public/cx.js';

/**
 * Stacks on mobile, a row on `sm+`. With `sticky` the title/actions row pins
 * while scrolling (breadcrumbs stay in the flow); it renders without a
 * wrapper so the tall ancestor stays its containing block.
 *
 * @param {import('remix/component').Handle<{
 *   breadcrumbs?: import('remix/component').RemixNode,
 *   title: import('remix/component').RemixNode,
 *   subtitle?: import('remix/component').RemixNode,
 *   actions?: import('remix/component').RemixNode,
 *   sticky?: boolean,
 *   className?: string,
 * }>} handle
 */
export function PageHeader(handle) {
  return () => {
    const {
      breadcrumbs,
      title,
      subtitle,
      actions,
      sticky = false,
      className = '',
    } = handle.props;
    const titleBlock = (
      <>
        <div className="min-w-0">
          <h1 className="text-text truncate text-2xl font-semibold tracking-tight">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-text-muted mt-1.5 text-sm leading-relaxed">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </>
    );

    if (sticky) {
      return (
        <>
          {breadcrumbs}
          <div
            className={cx(
              'border-border/50 bg-bg/90 sticky top-0 z-10 mb-8 flex flex-col gap-4 border-b py-4 backdrop-blur backdrop-filter supports-backdrop-filter:bg-bg/80 sm:flex-row sm:items-center sm:justify-between',
              className
            )}
          >
            {titleBlock}
          </div>
        </>
      );
    }

    return (
      <div className={cx('mb-8', className)}>
        {breadcrumbs}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {titleBlock}
        </div>
      </div>
    );
  };
}
