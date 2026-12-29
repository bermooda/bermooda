// app/ui/admin/primary-link.jsx
// The accent "New …" link of admin lists, in the page header, in a card
// header and in the empty state: the markup and class strings of the React
// list pages. Left out when the user's role may not open the page.

import { getAccess } from '#/ui/admin/access.js';
import { PlusIcon } from '#/ui/public/icons/outline-24.js';

const CLASSES = {
  header:
    'bg-accent text-accent-fg hover:bg-accent-hover focus-visible:outline-accent inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-semibold shadow-sm transition focus-visible:outline focus-visible:outline-offset-2',
  card: 'bg-accent text-accent-fg hover:bg-accent-hover focus-visible:outline-accent inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold shadow-sm transition focus-visible:outline focus-visible:outline-offset-2',
  empty:
    'bg-accent text-accent-fg hover:bg-accent-hover inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold shadow-sm transition',
};

/**
 * @param {import('remix/component').Handle<{
 *   href: string,
 *   label: string,
 *   variant?: 'header' | 'card' | 'empty',
 *   icon?: import('remix/component').Component<any>,
 * }>} handle `header`: the page header action; `card`: a card header's
 *   (`CardHeader` `action`); `empty`: the empty state's;
 *   `icon`: in place of the plus
 */
export function NewLink(handle) {
  return () => {
    const {
      href,
      label,
      variant = 'header',
      icon: Icon = PlusIcon,
    } = handle.props;
    if (!getAccess(handle).canOpen(href)) return null;
    return (
      <a href={href} className={CLASSES[variant]}>
        <Icon className="h-4 w-4" />
        {label}
      </a>
    );
  };
}
