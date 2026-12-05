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
import { del, get, patch, post, put, route as remixRoute } from 'remix/routes';

/**
 * Remix route map. It mirrors the handler files: `routes.health` is handled by
 * `app/routes/health.js`, `routes.api.v1.cart.$token` by
 * `app/routes/api/v1/cart/$token.js`. A node's leaves are the methods its
 * file handles: GET `index` (`show` when the URL ends in a param), POST
 * `create` (`action` when it does not create a resource), PATCH `update`, PUT
 * `replace`, DELETE `destroy`, any method `index`.
 */
export const routes = remixRoute({
  health: { index: get('/health') },
  robots: { index: get('/robots.txt') },
  sitemap: { index: get('/sitemap.xml') },

  // Browser modules and styles of Remix pages (app/assets.server.js)
  assets: get('/_assets/*path'),

  // UI kit fixture pages (app/ui/fixtures), outside production only
  dev: {
    ui: {
      index: get('/dev/ui'),
      show: get('/dev/ui/:fixture'),
      action: post('/dev/ui/:fixture'),
    },
  },

  // Better Auth APIs, every method (admin staff, shop customers)
  auth: {
    admin: { index: '/admin/auth/*' },
    customer: { index: '/account/auth/*' },
  },

  // Payment provider webhooks
  webhooks: {
    $provider: { action: post('/webhooks/:provider') },
  },

  // Storefront REST API (/api/v1/*) and Admin REST API (/api/admin/v1/*)
  api: {
    v1: {
      catalog: {
        index: get('/api/v1/catalog'),
        $id: {
          show: get('/api/v1/catalog/:id'),
        },
      },
      products: {
        $productId: {
          reviews: {
            index: get('/api/v1/products/:productId/reviews'),
            create: post('/api/v1/products/:productId/reviews'),
          },
        },
      },
      categories: {
        index: get('/api/v1/categories'),
      },
      search: {
        index: get('/api/v1/search'),
      },
      cart: {
        create: post('/api/v1/cart'),
        $token: {
          show: get('/api/v1/cart/:token'),
          destroy: del('/api/v1/cart/:token'),
          lines: {
            create: post('/api/v1/cart/:token/lines'),
            $lineId: {
              update: patch('/api/v1/cart/:token/lines/:lineId'),
              destroy: del('/api/v1/cart/:token/lines/:lineId'),
            },
          },
        },
      },
      checkout: {
        create: post('/api/v1/checkout'),
        $id: {
          show: get('/api/v1/checkout/:id'),
          update: {
            action: post('/api/v1/checkout/:id/update'),
          },
        },
      },
      addresses: {
        validate: {
          action: post('/api/v1/addresses/validate'),
        },
      },
    },
    admin: {
      v1: {
        setup: {
          index: get('/api/admin/v1/setup'),
          admin: {
            action: post('/api/admin/v1/setup/admin'),
          },
          apiKey: {
            create: post('/api/admin/v1/setup/api-key'),
          },
        },
        products: {
          index: get('/api/admin/v1/products'),
          create: post('/api/admin/v1/products'),
          $id: {
            show: get('/api/admin/v1/products/:id'),
            update: patch('/api/admin/v1/products/:id'),
            destroy: del('/api/admin/v1/products/:id'),
          },
        },
        categories: {
          index: get('/api/admin/v1/categories'),
          create: post('/api/admin/v1/categories'),
          $id: {
            show: get('/api/admin/v1/categories/:id'),
            update: patch('/api/admin/v1/categories/:id'),
            destroy: del('/api/admin/v1/categories/:id'),
          },
        },
        themes: {
          index: get('/api/admin/v1/themes'),
          update: patch('/api/admin/v1/themes'),
        },
        plugins: {
          index: get('/api/admin/v1/plugins'),
          update: patch('/api/admin/v1/plugins'),
        },
        orders: {
          index: get('/api/admin/v1/orders'),
          $id: {
            show: get('/api/admin/v1/orders/:id'),
            update: patch('/api/admin/v1/orders/:id'),
            refunds: {
              create: post('/api/admin/v1/orders/:id/refunds'),
            },
            returns: {
              create: post('/api/admin/v1/orders/:id/returns'),
            },
            shipments: {
              create: post('/api/admin/v1/orders/:id/shipments'),
            },
            documents: {
              invoice: {
                index: get('/api/admin/v1/orders/:id/documents/invoice'),
              },
            },
          },
        },
        shipments: {
          $id: {
            documents: {
              packingSlip: {
                index: get(
                  '/api/admin/v1/shipments/:id/documents/packing-slip'
                ),
              },
            },
          },
        },
        returns: {
          index: get('/api/admin/v1/returns'),
          $id: {
            show: get('/api/admin/v1/returns/:id'),
            $action: {
              action: post('/api/admin/v1/returns/:id/:action'),
            },
          },
        },
        reviews: {
          index: get('/api/admin/v1/reviews'),
          $id: {
            show: get('/api/admin/v1/reviews/:id'),
            update: patch('/api/admin/v1/reviews/:id'),
            destroy: del('/api/admin/v1/reviews/:id'),
          },
        },
        pages: {
          index: get('/api/admin/v1/pages'),
          create: post('/api/admin/v1/pages'),
          $id: {
            show: get('/api/admin/v1/pages/:id'),
            update: patch('/api/admin/v1/pages/:id'),
            destroy: del('/api/admin/v1/pages/:id'),
          },
        },
        menus: {
          index: get('/api/admin/v1/menus'),
          $handle: {
            show: get('/api/admin/v1/menus/*handle'),
            replace: put('/api/admin/v1/menus/*handle'),
            update: patch('/api/admin/v1/menus/*handle'),
          },
        },
        customers: {
          index: get('/api/admin/v1/customers'),
          $id: {
            show: get('/api/admin/v1/customers/:id'),
            update: patch('/api/admin/v1/customers/:id'),
            storeCredit: {
              index: get('/api/admin/v1/customers/:id/store-credit'),
              create: post('/api/admin/v1/customers/:id/store-credit'),
            },
            consent: {
              index: get('/api/admin/v1/customers/:id/consent'),
              update: patch('/api/admin/v1/customers/:id/consent'),
            },
            dataExport: {
              index: get('/api/admin/v1/customers/:id/data-export'),
            },
            erase: {
              action: post('/api/admin/v1/customers/:id/erase'),
            },
          },
        },
        inventory: {
          locations: {
            index: get('/api/admin/v1/inventory/locations'),
            create: post('/api/admin/v1/inventory/locations'),
          },
          levels: {
            replace: put('/api/admin/v1/inventory/levels'),
          },
        },
        giftCards: {
          index: get('/api/admin/v1/gift-cards'),
          create: post('/api/admin/v1/gift-cards'),
        },
        loyalty: {
          index: get('/api/admin/v1/loyalty'),
          update: patch('/api/admin/v1/loyalty'),
        },
        settings: {
          index: get('/api/admin/v1/settings'),
          update: patch('/api/admin/v1/settings'),
        },
        storage: {
          index: get('/api/admin/v1/storage'),
        },
        addressValidation: {
          providers: {
            index: get('/api/admin/v1/address-validation/providers'),
          },
          validate: {
            action: post('/api/admin/v1/address-validation/validate'),
          },
        },
        media: {
          create: post('/api/admin/v1/media'),
          $id: {
            show: get('/api/admin/v1/media/:id'),
          },
        },
        adminUsers: {
          index: get('/api/admin/v1/admin-users'),
          $id: {
            show: get('/api/admin/v1/admin-users/:id'),
            update: patch('/api/admin/v1/admin-users/:id'),
          },
        },
        auditLogs: {
          index: get('/api/admin/v1/audit-logs'),
          $id: {
            show: get('/api/admin/v1/audit-logs/:id'),
          },
        },
        wishlists: {
          index: get('/api/admin/v1/wishlists'),
          action: post('/api/admin/v1/wishlists'),
        },
        wishlistItems: {
          $id: {
            show: get('/api/admin/v1/wishlist-items/:id'),
            destroy: del('/api/admin/v1/wishlist-items/:id'),
          },
        },
        backInStockSubscriptions: {
          index: get('/api/admin/v1/back-in-stock-subscriptions'),
          $id: {
            show: get('/api/admin/v1/back-in-stock-subscriptions/:id'),
            destroy: del('/api/admin/v1/back-in-stock-subscriptions/:id'),
          },
        },
        pos: {
          index: get('/api/admin/v1/pos'),
          action: post('/api/admin/v1/pos'),
          sessions: {
            $id: {
              show: get('/api/admin/v1/pos/sessions/:id'),
            },
          },
        },
        subscriptions: {
          index: get('/api/admin/v1/subscriptions'),
          create: post('/api/admin/v1/subscriptions'),
          plans: {
            index: get('/api/admin/v1/subscriptions/plans'),
            create: post('/api/admin/v1/subscriptions/plans'),
            $id: {
              show: get('/api/admin/v1/subscriptions/plans/:id'),
              update: patch('/api/admin/v1/subscriptions/plans/:id'),
            },
          },
          $id: {
            show: get('/api/admin/v1/subscriptions/:id'),
            update: patch('/api/admin/v1/subscriptions/:id'),
          },
        },
        discounts: {
          index: get('/api/admin/v1/discounts'),
          create: post('/api/admin/v1/discounts'),
          $id: {
            show: get('/api/admin/v1/discounts/:id'),
            update: patch('/api/admin/v1/discounts/:id'),
            destroy: del('/api/admin/v1/discounts/:id'),
          },
        },
        collections: {
          index: get('/api/admin/v1/collections'),
          create: post('/api/admin/v1/collections'),
          $id: {
            show: get('/api/admin/v1/collections/:id'),
            update: patch('/api/admin/v1/collections/:id'),
            destroy: del('/api/admin/v1/collections/:id'),
          },
        },
        channels: {
          index: get('/api/admin/v1/channels'),
          create: post('/api/admin/v1/channels'),
          $id: {
            show: get('/api/admin/v1/channels/:id'),
            update: patch('/api/admin/v1/channels/:id'),
          },
        },
        companies: {
          index: get('/api/admin/v1/companies'),
          create: post('/api/admin/v1/companies'),
          $id: {
            show: get('/api/admin/v1/companies/:id'),
            action: post('/api/admin/v1/companies/:id'),
          },
        },
        quotes: {
          index: get('/api/admin/v1/quotes'),
          create: post('/api/admin/v1/quotes'),
          $id: {
            show: get('/api/admin/v1/quotes/:id'),
            update: patch('/api/admin/v1/quotes/:id'),
          },
        },
        apiKeys: {
          index: get('/api/admin/v1/api-keys'),
          create: post('/api/admin/v1/api-keys'),
          $id: {
            show: get('/api/admin/v1/api-keys/:id'),
            destroy: del('/api/admin/v1/api-keys/:id'),
          },
        },
        webhookSubscriptions: {
          index: get('/api/admin/v1/webhook-subscriptions'),
          create: post('/api/admin/v1/webhook-subscriptions'),
          $id: {
            show: get('/api/admin/v1/webhook-subscriptions/:id'),
            update: patch('/api/admin/v1/webhook-subscriptions/:id'),
            destroy: del('/api/admin/v1/webhook-subscriptions/:id'),
          },
        },
        marketing: {
          segments: {
            index: get('/api/admin/v1/marketing/segments'),
            create: post('/api/admin/v1/marketing/segments'),
            $id: {
              show: get('/api/admin/v1/marketing/segments/:id'),
              update: patch('/api/admin/v1/marketing/segments/:id'),
              destroy: del('/api/admin/v1/marketing/segments/:id'),
            },
          },
          campaigns: {
            index: get('/api/admin/v1/marketing/campaigns'),
            create: post('/api/admin/v1/marketing/campaigns'),
            $id: {
              show: get('/api/admin/v1/marketing/campaigns/:id'),
              send: {
                action: post('/api/admin/v1/marketing/campaigns/:id/send'),
              },
            },
          },
          abandonedCartSequences: {
            index: get('/api/admin/v1/marketing/abandoned-cart-sequences'),
            create: post('/api/admin/v1/marketing/abandoned-cart-sequences'),
            run: {
              action: post(
                '/api/admin/v1/marketing/abandoned-cart-sequences/run'
              ),
            },
            $id: {
              show: get('/api/admin/v1/marketing/abandoned-cart-sequences/:id'),
              update: patch(
                '/api/admin/v1/marketing/abandoned-cart-sequences/:id'
              ),
            },
          },
        },
        reports: {
          overview: {
            index: get('/api/admin/v1/reports/overview'),
          },
          salesOverTime: {
            index: get('/api/admin/v1/reports/sales-over-time'),
          },
          salesByProduct: {
            index: get('/api/admin/v1/reports/sales-by-product'),
          },
          salesByCategory: {
            index: get('/api/admin/v1/reports/sales-by-category'),
          },
          ops: {
            index: get('/api/admin/v1/reports/ops'),
          },
          customers: {
            index: get('/api/admin/v1/reports/customers'),
          },
          inventory: {
            index: get('/api/admin/v1/reports/inventory'),
          },
          exports: {
            index: get('/api/admin/v1/reports/exports'),
          },
          dashboard: {
            index: get('/api/admin/v1/reports/dashboard'),
          },
        },
        scheduledExports: {
          index: get('/api/admin/v1/scheduled-exports'),
          create: post('/api/admin/v1/scheduled-exports'),
          $id: {
            show: get('/api/admin/v1/scheduled-exports/:id'),
            destroy: del('/api/admin/v1/scheduled-exports/:id'),
            run: {
              action: post('/api/admin/v1/scheduled-exports/:id/run'),
            },
          },
        },
        exportRuns: {
          $id: {
            show: get('/api/admin/v1/export-runs/:id'),
          },
        },
        imports: {
          create: post('/api/admin/v1/imports'),
        },
      },
    },
  },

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
