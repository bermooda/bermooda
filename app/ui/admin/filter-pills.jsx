// app/ui/admin/filter-pills.jsx
// Segmented pills that switch a list filter: the markup and class strings of
// app/components/admin/filter-pills.jsx. Every option is a link (the React
// pills without `href` set search params in the browser).

import { cx } from '#/ui/public/cx.js';

const PILL =
  'rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * @param {import('remix/component').Handle<{
 *   options: { value: string, label: import('remix/component').RemixNode, href: string }[],
 *   value: string,
 *   ariaLabel?: string,
 *   className?: string,
 * }>} handle
 */
export function FilterPills(handle) {
  return () => {
    const { options, value, ariaLabel, className } = handle.props;
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className={cx('flex flex-wrap gap-1.5', className)}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <a
              key={option.value}
              href={option.href}
              aria-current={active ? 'page' : undefined}
              className={cx(
                PILL,
                active
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface-2 text-text-muted hover:text-text'
              )}
            >
              {option.label}
            </a>
          );
        })}
      </div>
    );
  };
}

/**
 * The URL of a list with `name` set to `value` (removed when `value` is
 * empty) and paging reset (React: `setSearchParams` with `page` deleted).
 *
 * @param {URL} url the current list URL
 * @param {string} name
 * @param {string} value
 */
export function filterHref(url, name, value) {
  const params = new URLSearchParams(url.search);
  if (value) params.set(name, value);
  else params.delete(name);
  params.delete('page');
  const query = params.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}
