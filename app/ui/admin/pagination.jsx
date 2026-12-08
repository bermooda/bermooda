// app/ui/admin/pagination.jsx
// Previous/next paging of admin lists: the markup and class strings of
// app/components/admin/pagination.jsx. The buttons submit a GET form that
// keeps the list's other query parameters (React: `setSearchParams`), so
// paging works without JavaScript.

import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';

/**
 * Renders nothing for a single page.
 *
 * @param {import('remix/component').Handle<{
 *   page: number,
 *   totalPages: number,
 *   search?: string,
 *   className?: string,
 * }>} handle `search` is the list's current query string (`url.search`);
 *   its parameters other than `page` are kept
 */
export function Pagination(handle) {
  return () => {
    const { page, totalPages, search = '', className = '' } = handle.props;
    if (totalPages <= 1) return null;
    const t = getT(handle);
    const kept = [...new URLSearchParams(search)].filter(
      ([name]) => name !== 'page'
    );

    return (
      <div
        className={`text-text-muted mt-4 flex items-center justify-between gap-3 text-sm ${className}`}
      >
        <span>{t('admin.pagination.pageOf', { page, totalPages })}</span>
        <form method="get" className="flex gap-2">
          {kept.map(([name, value], index) => (
            <input
              key={`${name}-${index}`}
              type="hidden"
              name={name}
              value={value}
            />
          ))}
          <Button
            type="submit"
            variant="secondary"
            name="page"
            value={String(page - 1)}
            disabled={page <= 1}
          >
            {t('admin.pagination.previous')}
          </Button>
          <Button
            type="submit"
            variant="secondary"
            name="page"
            value={String(page + 1)}
            disabled={page >= totalPages}
          >
            {t('admin.pagination.next')}
          </Button>
        </form>
      </div>
    );
  };
}
