// app/ui/admin/breadcrumbs.jsx
// The trail of admin detail and nested pages: the markup and class strings
// of app/components/admin/breadcrumbs.jsx, unchanged.

import { adminLinkProps } from '#/ui/admin/remix-paths';
import { getT } from '#/ui/app-context';
import { cx } from '#/ui/public/cx';
import { ChevronRightIcon } from '#/ui/public/icons/solid-20';

/**
 * @param {import('remix/component').Handle<{
 *   items: { label: string, href?: string }[],
 *   className?: string,
 * }>} handle the last item is the current page
 */
export function Breadcrumbs(handle) {
  return () => {
    const t = getT(handle);
    const { items, className } = handle.props;
    return (
      <nav
        aria-label={t('admin.breadcrumbs.ariaLabel')}
        className={cx('mb-3', className)}
      >
        <ol className="text-text-muted flex flex-wrap items-center gap-1.5 text-sm">
          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            return (
              <li
                key={`${item.label}-${index}`}
                className="flex items-center gap-1.5"
              >
                {index > 0 ? (
                  <ChevronRightIcon
                    className="text-text-muted/60 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
                {item.href && !isLast ? (
                  <a
                    href={item.href}
                    className="hover:text-text transition-colors"
                    {...adminLinkProps(item.href)}
                  >
                    {item.label}
                  </a>
                ) : (
                  <span
                    className={cx(isLast && 'text-text font-medium')}
                    aria-current={isLast ? 'page' : undefined}
                  >
                    {item.label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    );
  };
}
