// app/ui/admin/access.js
// Which permissions each signed-in admin page needs: the one list the router
// enforces (`requireAccess` in `#/ui/admin/page.server.jsx`) and the sidebar,
// command palette and "New …" links follow (`getAccess(handle).canOpen`).

import { createMultiMatcher } from 'remix/route-pattern/match';

import { SETTINGS_MANAGE_PERMISSION } from '#/core/rbac/defaults.js';

import { routes } from '#/routes.js';

/**
 * Permissions (`resource:action`, `#/core/rbac`) of a page, all of them
 * required: `read` to open it (GET, HEAD), `write` for every other method.
 *
 * @typedef {{ read: string[], write: string[] }} PageAccess
 */

/** Every signed-in user, whatever their role: their own account pages. */
const SIGNED_IN = { read: [], write: [] };

/** @param {string} resource @returns {PageAccess} */
const page = (resource) => ({
  read: [`${resource}:read`],
  write: [`${resource}:write`],
});

/**
 * Pages of use only to someone who may submit them ("New …" forms).
 *
 * @param {...string} permissions
 * @returns {PageAccess}
 */
const only = (...permissions) => ({ read: permissions, write: permissions });

const { admin } = routes;

/**
 * A page without a resource of its own falls under the closest one that has
 * staff defaults (collections under categories, quotes under orders, …):
 * shops store the staff permissions once, so a new resource would lock the
 * staff of every existing shop out.
 *
 * @type {Map<object, PageAccess>} by route map node
 */
export const ADMIN_ACCESS = new Map([
  [admin.security, SIGNED_IN],

  [admin.dashboard, page('dashboard')],
  [admin.auditLog, page('audit-log')],
  // Posts run and delete scheduled exports.
  [admin.reports, { read: ['reports:read'], write: ['exports:write'] }],
  [admin.reports.export, page('exports')],
  [admin.reports.schedules.new, only('exports:write')],

  [admin.products, page('products')],
  [admin.products.new, only('products:write')],
  [admin.products.$id, page('products')],
  [admin.products.$id.merchandising, page('products')],
  [admin.categories, page('categories')],
  [admin.categories.new, only('categories:write')],
  [admin.categories.$id, page('categories')],
  [admin.collections, page('categories')],
  [admin.collections.new, only('categories:write')],
  [admin.collections.$id, page('categories')],
  [admin.priceLists, page('price-lists')],
  [admin.priceLists.new, only('price-lists:write')],
  [admin.priceLists.$id, page('price-lists')],
  [admin.inventory, page('inventory')],
  [admin.inventory.new, only('inventory:write')],
  // Both list customers by email.
  [admin.backInStock, page('customers')],
  [admin.wishlists, page('customers')],
  // One page imports all three.
  [admin.import, only('products:write', 'customers:write', 'inventory:write')],

  [admin.pages, page('pages')],
  [admin.pages.new, only('pages:write')],
  [admin.pages.$id, page('pages')],
  [admin.menus, page('menus')],
  [admin.reviews, page('reviews')],

  [admin.orders, page('orders')],
  [admin.orders.$id, page('orders')],
  [admin.orders.$id.documents, page('orders')],
  [admin.shipments.$id.documents, page('shipments')],
  [admin.returns, page('returns')],
  [admin.discounts, page('discounts')],
  [admin.discounts.new, only('discounts:write')],
  [admin.discounts.$id, page('discounts')],
  [admin.giftCards, page('gift-cards')],
  [admin.giftCards.new, only('gift-cards:write')],
  // Subscription plans: how a product variant is sold.
  [admin.subscriptions, page('products')],
  [admin.subscriptions.new, only('products:write')],
  [admin.subscriptions.$id, page('products')],
  [admin.pos, page('orders')],
  [admin.quotes, page('orders')],
  [admin.quotes.new, only('orders:write')],
  [admin.quotes.$id, page('orders')],

  [admin.customers, page('customers')],
  [admin.customers.new, only('customers:write')],
  [admin.customers.search, page('customers')],
  [admin.customers.$id, page('customers')],
  [admin.customerGroups, page('customer-groups')],
  [admin.customerGroups.new, only('customer-groups:write')],
  [admin.customerGroups.$id, page('customer-groups')],
  [admin.companies, page('customers')],
  [admin.companies.new, only('customers:write')],
  [admin.companies.$id, page('customers')],
  [admin.loyalty, page('loyalty')],

  [admin.marketing, page('marketing')],
  [admin.marketing.segments.new, only('marketing:write')],
  [admin.marketing.campaigns.new, only('marketing:write')],
  [admin.marketing.sequences.new, only('marketing:write')],
  [admin.channels, page('channels')],
  [admin.channels.new, only('channels:write')],
  [admin.channels.$id, page('channels')],

  [admin.themes, page('themes')],
  [admin.plugins, page('plugins')],
  // A plugin's own admin pages; posts save its settings or run its actions.
  [admin.plugins.$pluginId, page('plugins')],
  // API keys and admin users: whoever manages them can do everything.
  [admin.apiSettings, only(SETTINGS_MANAGE_PERMISSION)],
  [admin.apiSettings.keys.new, only(SETTINGS_MANAGE_PERMISSION)],
  [admin.apiSettings.webhooks.new, only(SETTINGS_MANAGE_PERMISSION)],
  [admin.settings, only(SETTINGS_MANAGE_PERMISSION)],
  [admin.settings.users.new, only(SETTINGS_MANAGE_PERMISSION)],
]);

/**
 * What the forms of the customer page (`/admin/customers/:id`, by `intent`)
 * need on top of `customers:write`. Store credit is money, as gift cards are;
 * erasing cannot be undone.
 *
 * @type {Record<string, string>}
 */
export const CUSTOMER_INTENT_PERMISSIONS = {
  'issue-store-credit': 'gift-cards:write',
  'export-data': 'exports:read',
  'erase-customer': 'customers:delete',
};

/** @typedef {(permission: string) => boolean} Can */

/** @type {import('remix/route-pattern/match').MultiMatcher<string[]>} */
const readByUrl = createMultiMatcher();
for (const [node, { read }] of ADMIN_ACCESS) {
  readByUrl.add((node.index ?? node.show).pattern, read);
}

/**
 * Whether a user may follow a link: false for admin pages that would answer
 * with the 403 page. URLs outside the admin are open.
 *
 * @param {string} href
 * @param {Can} can
 * @returns {boolean}
 */
export function canOpen(href, can) {
  const url = new URL(href, 'http://admin.invalid');
  if (!url.pathname.startsWith('/admin/')) return true;
  return readByUrl.match(url)?.data.every(can) ?? false;
}

/**
 * Provides the signed-in user's permissions to the admin page below it.
 *
 * @param {import('remix/component').Handle<{
 *   can: Can,
 *   children?: import('remix/component').RemixNode,
 * }, Can>} handle
 */
export function AdminAccess(handle) {
  return () => {
    handle.context.set(handle.props.can);
    return handle.props.children;
  };
}

/**
 * The signed-in user's permissions, for what a page shows. They hide what
 * would be refused; the router and the handlers do the refusing. Everything
 * is allowed outside an admin page (component tests).
 *
 * @param {import('remix/component').Handle<any>} handle
 * @returns {{ can: Can, canOpen: (href: string) => boolean }}
 */
export function getAccess(handle) {
  const can = handle.context.get(AdminAccess) ?? (() => true);
  return { can, canOpen: (href) => canOpen(href, can) };
}
