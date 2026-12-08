// app/router.js
// The Remix v3 router that serves every request (started by server.js).
//
// Native Remix routes are added here phase by phase: `routes` (app/routes.js)
// names the URLs, and each handler module under app/routes/ default-exports
// the controller for its node. Only `/__manifest` still goes to the legacy
// React Router app via `fallback`
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md). Admin URLs no
// page handles get the plain 404 page; every other URL nothing handles gets
// the storefront theme's.

import { constants as zlib } from 'node:zlib';

import { compression } from 'remix/middleware/compression';
import { logger as accessLog } from 'remix/middleware/logger';
import { render } from 'remix/middleware/render';
import { staticFiles } from 'remix/middleware/static';
import { createRouter, RequestMethods } from 'remix/router';

import logger from '#/utils/logger.server';
import { errorMiddleware } from '#/libs/error/middleware.server';

import { assets } from '#/assets.server';
import { routes } from '#/routes';
import * as adminPublic from '#/routes/admin/_public-layout';
import * as adminSignedIn from '#/routes/admin/_signed-in-layout';
import * as adminApi from '#/routes/api/admin/v1/_layout';
import setupStatus from '#/routes/api/admin/v1/setup';
import setupAdmin from '#/routes/api/admin/v1/setup/admin';
import setupApiKey from '#/routes/api/admin/v1/setup/api-key';
import * as storefrontApi from '#/routes/api/v1/_layout';
import adminAuth from '#/routes/auth/admin';
import customerAuth from '#/routes/auth/customer';
import devUi from '#/routes/dev/ui';
import health from '#/routes/health';
import robots from '#/routes/robots';
import sitemap from '#/routes/sitemap';
import * as storefront from '#/routes/storefront/_layout';
import setCurrency from '#/routes/storefront/api/set-currency';
import setLocale from '#/routes/storefront/api/set-locale';
import webhook from '#/routes/webhooks/$provider';
import { renderErrorPage, renderNotFoundPage } from '#/ui/page.server';
import { renderStorefrontNotFound } from '#/ui/storefront/page.server';

/** Vite fingerprints everything under `build/client/assets/`. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const ONE_HOUR = 'public, max-age=3600';

/**
 * Brotli quality for on-the-fly compression. zlib defaults to 11, which takes
 * ~300 ms for the 180 KB client entry on every request and delays hydration.
 * 4 is what Express `compression` (react-router-serve) used: as fast as gzip,
 * and smaller.
 */
export const BROTLI_QUALITY = 4;

/**
 * URL patterns still served by the React Router app: only its lazy route
 * discovery endpoint, until Phase 6 removes it.
 */
const FALLBACK_PATTERNS = ['/__manifest'];

/**
 * Creates the app router.
 *
 * @param {object} [options]
 * @param {((request: Request) => Response | Promise<Response>) | null} [options.fallback]
 *   The React Router request handler, for `FALLBACK_PATTERNS`. Without it,
 *   those get the 404 page.
 * @param {string | null} [options.clientDir] Built browser files to serve
 *   (`build/client`). Null in development, where Vite serves them.
 * @param {import('remix/router').RequestHandler} [options.notFound] Answers
 *   the URLs nothing handles. Defaults to the storefront theme's 404 page.
 * @returns {import('remix/router').Router}
 */
export function createAppRouter({
  fallback = null,
  clientDir = null,
  notFound = renderStorefrontNotFoundPage,
} = {}) {
  /** @type {import('remix/router').Middleware[]} */
  const middleware = [
    accessLog({
      format: '%method %path %status %contentLength - %duration ms',
      colors: false,
      log: (line) => logger.info(line),
    }),
    compression({
      brotli: { params: { [zlib.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } },
    }),
    errorMiddleware({ renderHtml: renderErrorPage }),
  ];
  if (clientDir) {
    middleware.push(
      staticFiles(clientDir, {
        filter: (path) => path.startsWith('assets/'),
        cacheControl: IMMUTABLE,
        index: false,
      }),
      staticFiles(clientDir, { cacheControl: ONE_HOUR, index: false })
    );
  }

  // After the static files: `context.render` for Remix pages, resolving
  // islands (`clientEntry`) to script URLs through the asset server.
  middleware.push(render({ assets }));

  const router = createRouter({ middleware, defaultHandler: notFound });

  /** @param {import('remix/router').RequestContext} context */
  const legacy = (context) =>
    fallback ? fallback(context.request) : renderNotFoundPage(context);
  for (const pattern of FALLBACK_PATTERNS) {
    router.route('ANY', pattern, legacy);
  }
  // Admin URLs no page handles get the plain 404 page, as under React Router,
  // not the storefront theme's. Every admin route is more specific.
  router.route('ANY', '/admin/*path', renderNotFoundPage);

  router.get(routes.assets, async (context) => {
    const response = await assets.fetch(context.request);
    if (response) return response;
    return renderNotFoundPage(context);
  });

  mapController(router, routes.health, health);
  mapController(router, routes.robots, robots);
  mapController(router, routes.sitemap, sitemap);
  mapGroup(router, storefront);
  mapController(router, routes.storefront.api.setLocale, setLocale);
  mapController(router, routes.storefront.api.setCurrency, setCurrency);
  mapController(router, routes.webhooks.$provider, webhook);
  mapGroup(router, adminPublic);
  mapGroup(router, adminSignedIn);
  mapController(router, routes.auth.admin, adminAuth);
  mapController(router, routes.auth.customer, customerAuth);
  mapGroup(router, storefrontApi);
  mapController(router, routes.api.admin.v1.setup, setupStatus);
  mapController(router, routes.api.admin.v1.setup.admin, setupAdmin);
  mapController(router, routes.api.admin.v1.setup.apiKey, setupApiKey);
  mapGroup(router, adminApi);
  if (process.env.NODE_ENV !== 'production') {
    mapController(router, routes.dev.ui, devUi);
  }

  return router;
}

/**
 * The theme's 404 page, with the storefront layout data it renders with.
 *
 * @param {import('remix/router').RequestContext} context
 */
function renderStorefrontNotFoundPage(context) {
  return storefront.storefrontMiddleware(context, () =>
    renderStorefrontNotFound(context)
  );
}

/**
 * Maps the controllers of a route group (an `app/routes/**\/_layout.js`
 * module) with the group's middleware in front of each controller's own.
 *
 * @param {import('remix/router').Router} router
 * @param {{ middleware: import('remix/router').Middleware[], controllers: [object, object][] }} group
 */
function mapGroup(router, group) {
  for (const [node, controller] of group.controllers) {
    mapController(router, node, controller, group.middleware);
  }
}

/**
 * Maps a controller to its route map node, then answers the methods its URLs
 * do not handle with `405` and an `Allow` header.
 *
 * Without that guard the router would try a less specific route that does
 * handle the method: `GET /api/admin/v1/marketing/abandoned-cart-sequences/run`
 * (POST only) would be served by `…/abandoned-cart-sequences/:id` with
 * `id: 'run'`. The guards run behind `middleware`, so the group's rate limit
 * and API key checks come first, as they do for the controller.
 *
 * @param {import('remix/router').Router} router
 * @param {object} node a route map node
 * @param {object} controller its controller (`createController`)
 * @param {import('remix/router').Middleware[]} [middleware] group middleware
 */
function mapController(router, node, controller, middleware = []) {
  router.map(
    node,
    middleware.length === 0
      ? controller
      : {
          ...controller,
          middleware: [...middleware, ...(controller.middleware ?? [])],
        }
  );

  /** @type {Map<string, Set<string>>} methods by URL pattern */
  const methodsByPattern = new Map();
  for (const leaf of Object.values(node)) {
    if (!leaf || typeof leaf.method !== 'string') continue; // a child node
    if (leaf.method === 'ANY') return; // every method is handled
    const pattern = String(leaf.pattern);
    if (!methodsByPattern.has(pattern))
      methodsByPattern.set(pattern, new Set());
    methodsByPattern.get(pattern).add(leaf.method);
  }

  for (const [pattern, methods] of methodsByPattern) {
    if (methods.has('GET')) methods.add('HEAD'); // GET routes serve HEAD
    const allow = RequestMethods.filter((method) => methods.has(method));
    const handler = ({ method }) =>
      new Response(`Method Not Allowed: ${method}`, {
        status: 405,
        headers: { Allow: allow.join(', ') },
      });
    for (const method of RequestMethods) {
      if (methods.has(method)) continue;
      router.route(method, pattern, { middleware, handler });
    }
  }
}
