// app/ui/admin/public/table.jsx
// Admin tables: the markup and class strings of
// app/components/admin/table.jsx, unchanged. In `public/` so islands can
// render them too.

import { cx } from '#/ui/public/cx.js';

/**
 * @typedef {import('remix/component').RemixNode} RemixNode
 */

/**
 * The attributes of a box that scrolls sideways and has no link or button in
 * it: without a tab stop, keyboard users cannot scroll it (Safari does not
 * add one itself).
 *
 * @param {string} label what the box shows
 */
export function scrollRegionProps(label) {
  return { 'role': 'region', 'aria-label': label, 'tabIndex': 0 };
}

/**
 * Responsive wrapper around a native `<table>`.
 *
 * - `default`: contained surface with border, shadow and horizontal scroll.
 * - `sticky`: page-aligned columns with frosted headers that pin to the
 *   viewport (`top-0`). Pair with `sticky` on `Th`, `Td`, `THead`, `TBody`.
 *
 * @param {import('remix/component').Handle<{
 *   variant?: 'default' | 'sticky',
 *   scrollLabel?: string,
 *   className?: string,
 *   children?: RemixNode,
 * }>} handle `scrollLabel`: for a table without links or buttons, what it
 *   shows; makes the scrolling box reachable by keyboard
 */
export function Table(handle) {
  return () => {
    const {
      variant = 'default',
      scrollLabel,
      className,
      children,
    } = handle.props;
    const scrollProps = scrollLabel ? scrollRegionProps(scrollLabel) : {};
    if (variant === 'sticky') {
      // No overflow wrapper from `sm` up: any non-visible overflow ancestor
      // becomes the sticky scrollport and breaks pinning to the viewport. On
      // phones the table scrolls itself instead of the page.
      return (
        <div
          {...scrollProps}
          className={cx('relative flow-root max-sm:overflow-x-auto', className)}
        >
          <div className="inline-block min-w-full align-middle">
            <table className="min-w-full border-separate border-spacing-0">
              {children}
            </table>
          </div>
        </div>
      );
    }

    return (
      <div
        className={cx(
          'border-border bg-surface overflow-hidden rounded-xl border shadow-xs',
          className
        )}
      >
        <div {...scrollProps} className="overflow-x-auto">
          <table className="divide-border w-max min-w-full divide-y">
            {children}
          </table>
        </div>
      </div>
    );
  };
}

/**
 * Header cell; `sticky` for the frosted sticky header.
 *
 * @param {import('remix/component').Handle<{
 *   sticky?: boolean,
 *   className?: string,
 *   children?: RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function Th(handle) {
  return () => {
    const { sticky = false, className, children, ...rest } = handle.props;
    return (
      <th
        scope="col"
        className={cx(
          sticky
            ? 'text-text border-border bg-bg/90 sticky top-0 z-10 border-b py-3.5 text-left text-sm font-semibold backdrop-blur backdrop-filter'
            : 'text-text-muted px-4 py-3 text-left text-xs font-medium tracking-wide uppercase',
          className
        )}
        {...rest}
      >
        {children}
      </th>
    );
  };
}

/**
 * Body cell; `sticky` for the border-per-cell style of sticky tables.
 *
 * @param {import('remix/component').Handle<{
 *   sticky?: boolean,
 *   className?: string,
 *   children?: RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function Td(handle) {
  return () => {
    const { sticky = false, className, children, ...rest } = handle.props;
    return (
      <td
        className={cx(
          sticky
            ? 'text-text-muted border-border border-b px-3 py-4 text-sm whitespace-nowrap'
            : 'text-text-muted px-4 py-3.5 text-sm',
          className
        )}
        {...rest}
      >
        {children}
      </td>
    );
  };
}

/**
 * Row with a hover affordance. A clickable row takes `data-href` (followed by
 * `#/ui/public/entry.js`) and contains a link to the same page: keyboard and
 * screen reader users follow that link, the row itself stays a table row.
 *
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   children?: RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function Tr(handle) {
  return () => {
    const { className, children, ...rest } = handle.props;
    return (
      <tr
        className={cx('hover:bg-surface-2/60 transition-colors', className)}
        {...rest}
      >
        {children}
      </tr>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   sticky?: boolean,
 *   className?: string,
 *   children?: RemixNode,
 * }>} handle
 */
export function THead(handle) {
  return () => {
    const { sticky = false, className, children } = handle.props;
    return (
      <thead className={cx(sticky ? undefined : 'bg-surface-2/50', className)}>
        {children}
      </thead>
    );
  };
}

/**
 * Body with row dividers (cells own their borders when `sticky`).
 *
 * @param {import('remix/component').Handle<{
 *   sticky?: boolean,
 *   className?: string,
 *   children?: RemixNode,
 * }>} handle
 */
export function TBody(handle) {
  return () => {
    const { sticky = false, className, children } = handle.props;
    return (
      <tbody
        className={cx(
          sticky
            ? '[&>tr:hover]:bg-surface-2/50'
            : 'divide-border [&>tr:hover]:bg-surface-2/50 divide-y',
          className
        )}
      >
        {children}
      </tbody>
    );
  };
}
