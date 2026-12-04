// The app's URL map, during the move to Remix v3 in two parts
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md):
//
// - the named export `routes`: URLs served by native Remix handlers, wired to
//   their controllers in app/router.js;
// - the default export: the legacy React Router config for everything else.
//
// A URL is in exactly one of them. This module imports only packages, so
// scripts/lib/route-patterns.mjs can load it with plain Node.

import { index, layout, prefix, route } from '@react-router/dev/routes';
import { get, post, route as remixRoute } from 'remix/routes';

/**
 * Remix route map. It mirrors the handler files: `routes.health` is handled by
 * `app/routes/health.js`, `routes.api.v1.cart.$token` by
 * `app/routes/api/v1/cart/$token.js`. A node's leaves are the methods its
 * file handles: GET `index` (`show` when the URL ends in a param), POST
 * `create` (`action` when it does not create a resource), PATCH `update`, PUT
 * `replace`, DELETE `destroy`.
 */
export const routes = remixRoute({
  health: { index: get('/health') },
  robots: { index: get('/robots.txt') },
  sitemap: { index: get('/sitemap.xml') },

  storefront: {
    api: {
      // Locale and currency switchers (POST, then redirect back)
      setLocale: {
        index: get('/api/set-locale'),
        action: post('/api/set-locale'),
      },
      setCurrency: {
        index: get('/api/set-currency'),
        action: post('/api/set-currency'),
      },
    },
  },
});

/**
 * React Router config (legacy). For more route config examples, see:
 * https://reactrouter.com/start/framework/routing
 *
 * @type {import('@react-router/dev/routes').RouteConfigEntry[]}
 */
export default [
  // ---------------------------------------------------------------------------
  // Storefront — all wrapped in the i18n/currency layout
  // ---------------------------------------------------------------------------

  layout('routes/storefront/_layout.jsx', [
    // Home
    index('routes/storefront/index.jsx'),

    // Product catalog
    route('products/:slug', 'routes/storefront/products/$slug.jsx'),
    route('categories/:slug', 'routes/storefront/categories/$slug.jsx'),
    route('collections/:handle', 'routes/storefront/collections/$handle.jsx'),

    // Search
    route('search', 'routes/storefront/search.jsx'),

    // Cart
    route('cart', 'routes/storefront/cart/index.jsx'),

    // Checkout — single-page flow
    route('checkout', 'routes/storefront/checkout/index.jsx'),
    route(
      'thank-you/:orderNumber',
      'routes/storefront/thank-you/$orderNumber.jsx'
    ),

    // Customer account — public auth pages (no authentication required)
    route('account/login', 'routes/storefront/account/login.jsx'),
    route('account/register', 'routes/storefront/account/register.jsx'),
    route(
      'account/forgot-password',
      'routes/storefront/account/forgot-password.jsx'
    ),
    route(
      'account/reset-password',
      'routes/storefront/account/reset-password.jsx'
    ),
    route('account/logout', 'routes/storefront/account/logout.jsx'),

    // Customer account — protected area (auth verified in inner layout loader)
    layout('routes/storefront/account/_layout.jsx', [
      route('account', 'routes/storefront/account/index.jsx'),
      route('account/orders', 'routes/storefront/account/orders.jsx'),
      route('account/orders/:id', 'routes/storefront/account/orders/$id.jsx'),
      route(
        'account/orders/:id/return',
        'routes/storefront/account/orders/$id/return.jsx'
      ),
      route('account/addresses', 'routes/storefront/account/addresses.jsx'),
      route('account/profile', 'routes/storefront/account/profile.jsx'),
      route('account/wishlist', 'routes/storefront/account/wishlist.jsx'),
      route('account/loyalty', 'routes/storefront/account/loyalty.jsx'),
    ]),

    // Plugin storefront dispatcher — static route, descriptor resolved at request time
    route('apps/:pluginId/*', 'routes/storefront/apps/$pluginId.jsx'),

    // CMS pages — catch-all slug route (after reserved prefixes)
    route(':slug', 'routes/storefront/pages/$slug.jsx'),
  ]),

  // ---------------------------------------------------------------------------
  // W2: Storefront public REST API (/api/v1/*) — no API key required for catalog
  // ---------------------------------------------------------------------------
  layout('routes/api/v1/_layout.jsx', [
    ...prefix('api/v1', [
      route('catalog', 'routes/api/v1/catalog.jsx'),
      route('catalog/:id', 'routes/api/v1/catalog/$id.jsx'),
      route(
        'products/:productId/reviews',
        'routes/api/v1/products/$productId/reviews.jsx'
      ),
      route('categories', 'routes/api/v1/categories.jsx'),
      route('search', 'routes/api/v1/search.jsx'),
      route('cart', 'routes/api/v1/cart.jsx'),
      route('cart/:token', 'routes/api/v1/cart/$token.jsx'),
      route('cart/:token/lines', 'routes/api/v1/cart/$token/lines.jsx'),
      route(
        'cart/:token/lines/:lineId',
        'routes/api/v1/cart/$token/lines/$lineId.jsx'
      ),
      route('checkout', 'routes/api/v1/checkout.jsx'),
      route('checkout/:id', 'routes/api/v1/checkout/$id.jsx'),
      route('checkout/:id/update', 'routes/api/v1/checkout/$id/update.jsx'),
      route('addresses/validate', 'routes/api/v1/addresses/validate.jsx'),
    ]),
  ]),

  // ---------------------------------------------------------------------------
  // Admin setup (no API key) — first admin + bootstrap key via SETUP_TOKEN
  // ---------------------------------------------------------------------------
  ...prefix('api/admin/v1', [
    route('setup', 'routes/api/admin/v1/setup.jsx'),
    route('setup/admin', 'routes/api/admin/v1/setup/admin.jsx'),
    route('setup/api-key', 'routes/api/admin/v1/setup/api-key.jsx'),
  ]),

  // ---------------------------------------------------------------------------
  // W2: Admin REST API (/api/admin/v1/*) — requires admin-scoped API key
  // ---------------------------------------------------------------------------
  layout('routes/api/admin/v1/_layout.jsx', [
    ...prefix('api/admin/v1', [
      route('products', 'routes/api/admin/v1/products.jsx'),
      route('products/:id', 'routes/api/admin/v1/products/$id.jsx'),
      route('categories', 'routes/api/admin/v1/categories.jsx'),
      route('categories/:id', 'routes/api/admin/v1/categories/$id.jsx'),
      route('themes', 'routes/api/admin/v1/themes.jsx'),
      route('plugins', 'routes/api/admin/v1/plugins.jsx'),
      route('orders', 'routes/api/admin/v1/orders.jsx'),
      route('orders/:id', 'routes/api/admin/v1/orders/$id.jsx'),
      route('orders/:id/refunds', 'routes/api/admin/v1/orders/$id/refunds.jsx'),
      route('orders/:id/returns', 'routes/api/admin/v1/orders/$id/returns.jsx'),
      route(
        'orders/:id/shipments',
        'routes/api/admin/v1/orders/$id/shipments.jsx'
      ),
      route(
        'orders/:id/documents/invoice',
        'routes/api/admin/v1/orders/$id/documents/invoice.jsx'
      ),
      route(
        'shipments/:id/documents/packing-slip',
        'routes/api/admin/v1/shipments/$id/documents/packing-slip.jsx'
      ),
      route(
        'returns/:id/:action',
        'routes/api/admin/v1/returns/$id/$action.jsx'
      ),
      route('returns/:id', 'routes/api/admin/v1/returns/$id.jsx'),
      route('returns', 'routes/api/admin/v1/returns.jsx'),
      route('reviews/:id', 'routes/api/admin/v1/reviews/$id.jsx'),
      route('reviews', 'routes/api/admin/v1/reviews.jsx'),
      route('pages/:id', 'routes/api/admin/v1/pages/$id.jsx'),
      route('pages', 'routes/api/admin/v1/pages.jsx'),
      route('menus/:handle', 'routes/api/admin/v1/menus/$handle.jsx'),
      route('menus', 'routes/api/admin/v1/menus.jsx'),
      route('customers', 'routes/api/admin/v1/customers.jsx'),
      route('customers/:id', 'routes/api/admin/v1/customers/$id.jsx'),
      route(
        'customers/:id/store-credit',
        'routes/api/admin/v1/customers/$id/store-credit.jsx'
      ),
      route(
        'customers/:id/consent',
        'routes/api/admin/v1/customers/$id/consent.jsx'
      ),
      route(
        'customers/:id/data-export',
        'routes/api/admin/v1/customers/$id/data-export.jsx'
      ),
      route(
        'customers/:id/erase',
        'routes/api/admin/v1/customers/$id/erase.jsx'
      ),
      route(
        'inventory/locations',
        'routes/api/admin/v1/inventory/locations.jsx'
      ),
      route('inventory/levels', 'routes/api/admin/v1/inventory/levels.jsx'),
      route('gift-cards', 'routes/api/admin/v1/gift-cards.jsx'),
      route('loyalty', 'routes/api/admin/v1/loyalty.jsx'),
      route('settings', 'routes/api/admin/v1/settings.jsx'),
      route('storage', 'routes/api/admin/v1/storage.jsx'),
      route(
        'address-validation/providers',
        'routes/api/admin/v1/address-validation/providers.jsx'
      ),
      route(
        'address-validation/validate',
        'routes/api/admin/v1/address-validation/validate.jsx'
      ),
      route('media', 'routes/api/admin/v1/media.jsx'),
      route('media/:id', 'routes/api/admin/v1/media/$id.jsx'),
      route('admin-users', 'routes/api/admin/v1/admin-users.jsx'),
      route('admin-users/:id', 'routes/api/admin/v1/admin-users/$id.jsx'),
      route('audit-logs', 'routes/api/admin/v1/audit-logs.jsx'),
      route('audit-logs/:id', 'routes/api/admin/v1/audit-logs/$id.jsx'),
      route('wishlists', 'routes/api/admin/v1/wishlists.jsx'),
      route('wishlist-items/:id', 'routes/api/admin/v1/wishlist-items/$id.jsx'),
      route(
        'back-in-stock-subscriptions/:id',
        'routes/api/admin/v1/back-in-stock-subscriptions/$id.jsx'
      ),
      route(
        'back-in-stock-subscriptions',
        'routes/api/admin/v1/back-in-stock-subscriptions.jsx'
      ),
      route('pos/sessions/:id', 'routes/api/admin/v1/pos/sessions/$id.jsx'),
      route('pos', 'routes/api/admin/v1/pos.jsx'),
      route(
        'subscriptions/plans/:id',
        'routes/api/admin/v1/subscriptions/plans/$id.jsx'
      ),
      route(
        'subscriptions/plans',
        'routes/api/admin/v1/subscriptions/plans.jsx'
      ),
      route('subscriptions/:id', 'routes/api/admin/v1/subscriptions/$id.jsx'),
      route('subscriptions', 'routes/api/admin/v1/subscriptions.jsx'),
      route('discounts', 'routes/api/admin/v1/discounts.jsx'),
      route('discounts/:id', 'routes/api/admin/v1/discounts/$id.jsx'),
      route('collections', 'routes/api/admin/v1/collections.jsx'),
      route('collections/:id', 'routes/api/admin/v1/collections/$id.jsx'),
      route('channels', 'routes/api/admin/v1/channels.jsx'),
      route('channels/:id', 'routes/api/admin/v1/channels/$id.jsx'),
      route('companies/:id', 'routes/api/admin/v1/companies/$id.jsx'),
      route('companies', 'routes/api/admin/v1/companies.jsx'),
      route('quotes/:id', 'routes/api/admin/v1/quotes/$id.jsx'),
      route('quotes', 'routes/api/admin/v1/quotes.jsx'),
      route('api-keys', 'routes/api/admin/v1/api-keys.jsx'),
      route('api-keys/:id', 'routes/api/admin/v1/api-keys/$id.jsx'),
      route(
        'webhook-subscriptions',
        'routes/api/admin/v1/webhook-subscriptions.jsx'
      ),
      route(
        'webhook-subscriptions/:id',
        'routes/api/admin/v1/webhook-subscriptions/$id.jsx'
      ),
      route('marketing/segments', 'routes/api/admin/v1/marketing/segments.jsx'),
      route(
        'marketing/segments/:id',
        'routes/api/admin/v1/marketing/segments/$id.jsx'
      ),
      route(
        'marketing/campaigns',
        'routes/api/admin/v1/marketing/campaigns.jsx'
      ),
      route(
        'marketing/campaigns/:id',
        'routes/api/admin/v1/marketing/campaigns/$id.jsx'
      ),
      route(
        'marketing/campaigns/:id/send',
        'routes/api/admin/v1/marketing/campaigns/$id/send.jsx'
      ),
      route(
        'marketing/abandoned-cart-sequences',
        'routes/api/admin/v1/marketing/abandoned-cart-sequences.jsx'
      ),
      route(
        'marketing/abandoned-cart-sequences/run',
        'routes/api/admin/v1/marketing/abandoned-cart-sequences/run.jsx'
      ),
      route(
        'marketing/abandoned-cart-sequences/:id',
        'routes/api/admin/v1/marketing/abandoned-cart-sequences/$id.jsx'
      ),
      route('reports/overview', 'routes/api/admin/v1/reports/overview.jsx'),
      route(
        'reports/sales-over-time',
        'routes/api/admin/v1/reports/sales-over-time.jsx'
      ),
      route(
        'reports/sales-by-product',
        'routes/api/admin/v1/reports/sales-by-product.jsx'
      ),
      route(
        'reports/sales-by-category',
        'routes/api/admin/v1/reports/sales-by-category.jsx'
      ),
      route('reports/ops', 'routes/api/admin/v1/reports/ops.jsx'),
      route('reports/customers', 'routes/api/admin/v1/reports/customers.jsx'),
      route('reports/inventory', 'routes/api/admin/v1/reports/inventory.jsx'),
      route('reports/exports', 'routes/api/admin/v1/reports/exports.jsx'),
      route('reports/dashboard', 'routes/api/admin/v1/reports/dashboard.jsx'),
      route('scheduled-exports', 'routes/api/admin/v1/scheduled-exports.jsx'),
      route(
        'scheduled-exports/:id',
        'routes/api/admin/v1/scheduled-exports/$id.jsx'
      ),
      route(
        'scheduled-exports/:id/run',
        'routes/api/admin/v1/scheduled-exports/$id/run.jsx'
      ),
      route('export-runs/:id', 'routes/api/admin/v1/export-runs/$id.jsx'),
      route('imports', 'routes/api/admin/v1/imports.jsx'),
    ]),
  ]),

  // ---------------------------------------------------------------------------
  // Better Auth API handlers
  // ---------------------------------------------------------------------------

  route('admin/auth/*', 'routes/auth/admin/index.jsx'),
  route('account/auth/*', 'routes/auth/customer/index.jsx'),

  // ---------------------------------------------------------------------------
  // Webhooks + infrastructure
  // ---------------------------------------------------------------------------

  route('webhooks/:provider', 'routes/webhooks/$provider.jsx'),

  // Admin panel
  ...prefix('admin', [
    // Public admin routes (no auth required)
    layout('routes/admin/public/_layout.jsx', [
      index('routes/admin/index.jsx'), // /admin → login or onboarding
      route('login', 'routes/admin/login.jsx'),
      route('forgot-password', 'routes/admin/forgot-password.jsx'),
      route('reset-password', 'routes/admin/reset-password.jsx'),
      route('verify-2fa', 'routes/admin/verify-2fa.jsx'),
      route('logout', 'routes/admin/logout.jsx'),
    ]),
    // Authenticated admin routes
    layout('routes/admin/_layout.jsx', [
      route('dashboard', 'routes/admin/dashboard.jsx'),
      route('security', 'routes/admin/security.jsx'),
      route('reports', 'routes/admin/reports/index.jsx'),
      route('reports/schedules/new', 'routes/admin/reports/schedules/new.jsx'),
      route('reports/export', 'routes/admin/reports/export.jsx'),
      route('audit-log', 'routes/admin/audit-log.jsx'),
      // Products (P5-3)
      route('products', 'routes/admin/products/index.jsx'),
      route('products/new', 'routes/admin/products/new.jsx'),
      route('products/:id', 'routes/admin/products/$id.jsx'),
      route(
        'products/:id/merchandising',
        'routes/admin/products/$id/merchandising.jsx'
      ),
      // Categories (P5-4)
      route('collections', 'routes/admin/collections/index.jsx'),
      route('collections/new', 'routes/admin/collections/new.jsx'),
      route('collections/:id', 'routes/admin/collections/$id.jsx'),
      route('import', 'routes/admin/import/index.jsx'),
      route('categories', 'routes/admin/categories/index.jsx'),
      route('categories/new', 'routes/admin/categories/new.jsx'),
      route('categories/:id', 'routes/admin/categories/$id.jsx'),
      // Content (W5)
      route('pages', 'routes/admin/pages/index.jsx'),
      route('pages/new', 'routes/admin/pages/new.jsx'),
      route('pages/:id', 'routes/admin/pages/$id.jsx'),
      route('menus', 'routes/admin/menus/index.jsx'),
      route('reviews', 'routes/admin/reviews/index.jsx'),
      // Orders (P5-5)
      route('orders', 'routes/admin/orders/index.jsx'),
      route('orders/:id', 'routes/admin/orders/$id.jsx'),
      route('returns', 'routes/admin/returns/index.jsx'),
      route('orders/:id/documents', 'routes/admin/orders/$id/documents.jsx'),
      route(
        'shipments/:id/documents',
        'routes/admin/shipments/$id/documents.jsx'
      ),
      // Customers (P5-6)
      route('customers', 'routes/admin/customers/index.jsx'),
      route('customers/new', 'routes/admin/customers/new.jsx'),
      route('customers/search', 'routes/admin/customers/search.jsx'),
      route('customers/:id', 'routes/admin/customers/$id.jsx'),
      // Discounts (P5-7)
      route('discounts', 'routes/admin/discounts/index.jsx'),
      route('discounts/new', 'routes/admin/discounts/new.jsx'),
      route('discounts/:id', 'routes/admin/discounts/$id.jsx'),
      route('inventory', 'routes/admin/inventory/index.jsx'),
      route('inventory/new', 'routes/admin/inventory/new.jsx'),
      route('back-in-stock', 'routes/admin/back-in-stock/index.jsx'),
      route('wishlists', 'routes/admin/wishlists/index.jsx'),
      route('customer-groups', 'routes/admin/customer-groups/index.jsx'),
      route('customer-groups/new', 'routes/admin/customer-groups/new.jsx'),
      route('customer-groups/:id', 'routes/admin/customer-groups/$id.jsx'),
      route('price-lists', 'routes/admin/price-lists/index.jsx'),
      route('price-lists/new', 'routes/admin/price-lists/new.jsx'),
      route('price-lists/:id', 'routes/admin/price-lists/$id.jsx'),
      route('gift-cards', 'routes/admin/gift-cards/index.jsx'),
      route('gift-cards/new', 'routes/admin/gift-cards/new.jsx'),
      route('subscriptions', 'routes/admin/subscriptions/index.jsx'),
      route('subscriptions/new', 'routes/admin/subscriptions/new.jsx'),
      route('subscriptions/:id', 'routes/admin/subscriptions/$id.jsx'),
      route('pos', 'routes/admin/pos/index.jsx'),
      route('companies', 'routes/admin/companies/index.jsx'),
      route('companies/new', 'routes/admin/companies/new.jsx'),
      route('companies/:id', 'routes/admin/companies/$id.jsx'),
      route('quotes', 'routes/admin/quotes/index.jsx'),
      route('quotes/new', 'routes/admin/quotes/new.jsx'),
      route('quotes/:id', 'routes/admin/quotes/$id.jsx'),
      route('loyalty', 'routes/admin/loyalty/index.jsx'),
      route('marketing', 'routes/admin/marketing/index.jsx'),
      route(
        'marketing/segments/new',
        'routes/admin/marketing/segments/new.jsx'
      ),
      route(
        'marketing/campaigns/new',
        'routes/admin/marketing/campaigns/new.jsx'
      ),
      route(
        'marketing/sequences/new',
        'routes/admin/marketing/sequences/new.jsx'
      ),
      route('channels', 'routes/admin/channels/index.jsx'),
      route('channels/new', 'routes/admin/channels/new.jsx'),
      route('channels/:id', 'routes/admin/channels/$id.jsx'),
      // Themes (P5-8)
      route('themes', 'routes/admin/themes/index.jsx'),
      // Plugins (P5-9)
      route('plugins', 'routes/admin/plugins/index.jsx'),
      route('plugins/:pluginId/*', 'routes/admin/plugins/$pluginId.jsx'),
      // API settings (W2)
      route('api-settings', 'routes/admin/api-settings.jsx'),
      route('api-settings/keys/new', 'routes/admin/api-settings/keys/new.jsx'),
      route(
        'api-settings/webhooks/new',
        'routes/admin/api-settings/webhooks/new.jsx'
      ),
      // Settings (P5-10)
      route('settings', 'routes/admin/settings/index.jsx'),
      route('settings/users/new', 'routes/admin/settings/users/new.jsx'),
    ]),
  ]),

  // 404 catch-all — must be last
  route('*', 'routes/404.jsx'),
];

/**
 * Routes that should be indexed by search engines (SEO).
 * Kept in routes.js because this module is loaded outside the app alias.
 */
export const INDEXED_ROUTES = [
  'account/login',
  'account/register',
  'sitemap.xml',
  '',
];
