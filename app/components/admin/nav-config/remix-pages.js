/**
 * The admin pages Remix serves (GET patterns of `routes.admin` in
 * `app/routes.js`, `:name` for params). The React admin reads this list,
 * because React Router cannot navigate to a URL it does not know: its links
 * to these pages load the document (`reloadDocument`). A test keeps the list
 * equal to the Remix route map; add each moved page here in the same change.
 *
 * Framework-free: both the React and the Remix admin import it.
 *
 * @type {readonly string[]}
 */
export const REMIX_ADMIN_PAGES = Object.freeze([
  '/admin',
  '/admin/login',
  '/admin/forgot-password',
  '/admin/reset-password',
  '/admin/verify-2fa',
  '/admin/logout',
  '/admin/security',
  '/admin/dashboard',
  '/admin/audit-log',
  '/admin/reports',
  '/admin/reports/export',
  '/admin/reports/schedules/new',
  '/admin/reviews',
  '/admin/back-in-stock',
  '/admin/wishlists',
  '/admin/customers',
  '/admin/customers/new',
  '/admin/customers/search',
  '/admin/customers/:id',
  '/admin/customer-groups',
  '/admin/customer-groups/new',
  '/admin/customer-groups/:id',
  '/admin/companies',
  '/admin/companies/new',
  '/admin/companies/:id',
  '/admin/price-lists',
  '/admin/price-lists/new',
  '/admin/price-lists/:id',
  '/admin/gift-cards',
  '/admin/gift-cards/new',
  '/admin/discounts',
  '/admin/discounts/new',
  '/admin/discounts/:id',
  '/admin/products',
  '/admin/products/new',
  '/admin/products/:id',
  '/admin/products/:id/merchandising',
  '/admin/categories',
  '/admin/categories/new',
  '/admin/categories/:id',
  '/admin/collections',
  '/admin/collections/new',
  '/admin/collections/:id',
  '/admin/pages',
  '/admin/pages/new',
  '/admin/pages/:id',
  '/admin/menus',
  '/admin/channels',
  '/admin/channels/new',
  '/admin/channels/:id',
  '/admin/settings',
  '/admin/settings/users/new',
  '/admin/api-settings',
  '/admin/api-settings/keys/new',
  '/admin/api-settings/webhooks/new',
  '/admin/loyalty',
  '/admin/themes',
  '/admin/plugins',
  '/admin/plugins/:pluginId(/*path)',
  '/admin/orders',
  '/admin/orders/:id',
  '/admin/orders/:id/documents',
  '/admin/returns',
  '/admin/shipments/:id/documents',
  '/admin/quotes',
  '/admin/quotes/new',
  '/admin/quotes/:id',
  '/admin/subscriptions',
  '/admin/subscriptions/new',
  '/admin/subscriptions/:id',
  '/admin/inventory',
  '/admin/inventory/new',
  '/admin/marketing',
  '/admin/marketing/segments/new',
  '/admin/marketing/campaigns/new',
  '/admin/marketing/sequences/new',
  '/admin/import',
  '/admin/pos',
]);

/**
 * Whether `href` (a path, with or without query and hash) matches one of
 * `patterns`, where a `:name` segment matches any single segment and an
 * optional `(/*name)` tail matches any further segments.
 *
 * @param {Iterable<string>} patterns
 * @param {string} href
 */
export function matchesAdminPattern(patterns, href) {
  const segments = href.split(/[?#]/)[0].split('/');
  for (const pattern of patterns) {
    const tail = pattern.match(/\(\/\*\w*\)$/);
    const parts = (tail ? pattern.slice(0, tail.index) : pattern).split('/');
    if (
      (tail
        ? segments.length >= parts.length
        : parts.length === segments.length) &&
      parts.every(
        (part, index) =>
          part === segments[index] ||
          (part.startsWith(':') && segments[index] !== '')
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether Remix serves the admin page at `href`.
 *
 * @param {string} href
 */
export function isRemixAdminPage(href) {
  return matchesAdminPattern(REMIX_ADMIN_PAGES, href);
}
