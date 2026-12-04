// app/router.js
// The Remix v3 router that serves every request (started by server.js).
//
// Native Remix routes are added here phase by phase: `routes` (app/routes.js)
// names the URLs, and each handler module under app/routes/ default-exports
// the controller for its node. Until a URL has moved, it falls through to the
// legacy React Router app via `fallback`
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md).

import { constants as zlib } from 'node:zlib';

import { compression } from 'remix/middleware/compression';
import { logger as accessLog } from 'remix/middleware/logger';
import { staticFiles } from 'remix/middleware/static';
import { createRouter, RequestMethods } from 'remix/router';

import logger from '#/utils/logger.server';
import { errorMiddleware } from '#/libs/error/middleware.server';

import { routes } from '#/routes';
import * as adminApi from '#/routes/api/admin/v1/_layout';
import setupStatus from '#/routes/api/admin/v1/setup';
import setupAdmin from '#/routes/api/admin/v1/setup/admin';
import setupApiKey from '#/routes/api/admin/v1/setup/api-key';
import * as storefrontApi from '#/routes/api/v1/_layout';
import adminAuth from '#/routes/auth/admin';
import customerAuth from '#/routes/auth/customer';
import health from '#/routes/health';
import robots from '#/routes/robots';
import sitemap from '#/routes/sitemap';
import setCurrency from '#/routes/storefront/api/set-currency';
import setLocale from '#/routes/storefront/api/set-locale';
import webhook from '#/routes/webhooks/$provider';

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
 * Creates the app router.
 *
 * @param {object} options
 * @param {(request: Request) => Response | Promise<Response>} options.fallback
 *   Handles every request no Remix route or static file answered (the React
 *   Router request handler).
 * @param {string | null} [options.clientDir] Built browser files to serve
 *   (`build/client`). Null in development, where Vite serves them.
 * @returns {import('remix/router').Router}
 */
export function createAppRouter({ fallback, clientDir = null }) {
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
    errorMiddleware(),
    reactRouterMethodErrors(),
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

  const router = createRouter({
    middleware,
    defaultHandler: ({ request }) => fallback(request),
  });

  mapController(router, routes.health, health);
  mapController(router, routes.robots, robots);
  mapController(router, routes.sitemap, sitemap);
  mapController(router, routes.storefront.api.setLocale, setLocale);
  mapController(router, routes.storefront.api.setCurrency, setCurrency);
  mapController(router, routes.webhooks.$provider, webhook);
  mapController(router, routes.auth.admin, adminAuth);
  mapController(router, routes.auth.customer, customerAuth);
  mapGroup(router, storefrontApi);
  mapController(router, routes.api.admin.v1.setup, setupStatus);
  mapController(router, routes.api.admin.v1.setup.admin, setupAdmin);
  mapController(router, routes.api.admin.v1.setup.apiKey, setupApiKey);
  mapGroup(router, adminApi);

  return router;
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

const UNEXPECTED_ERROR = { message: 'Unexpected Server Error' };

/**
 * Temporary (Phase 2): answers a request whose method a moved URL does not
 * handle the way React Router answered it, so moving a route keeps its HTTP
 * contract. The router itself replies `405` with an `Allow` header; React
 * Router replied:
 *
 * - `400 {"message": …}` to GET or HEAD when the route had no `loader`;
 * - `405 {"error": "Method not allowed"}` from the route's own method check
 *   when it had an `action`;
 * - `405 {"message": …}` to other methods when it had no `action`.
 *
 * Webhooks keep the router's answer (`GET /webhooks/:provider` was a bug).
 *
 * Removed together with the hand-written `requireMethod` checks.
 *
 * @returns {import('remix/router').Middleware}
 */
function reactRouterMethodErrors() {
  return async (context, next) => {
    const response = await next();
    const allow = response.headers.get('Allow');
    if (response.status !== 405 || allow == null) return response;
    if (context.url.pathname.startsWith('/webhooks/')) return response;

    if (context.method === 'GET' || context.method === 'HEAD') {
      return Response.json(UNEXPECTED_ERROR, { status: 400 });
    }
    const hasAction = allow
      .split(',')
      .some((method) => !['GET', 'HEAD'].includes(method.trim()));
    return hasAction
      ? Response.json({ error: 'Method not allowed' }, { status: 405 })
      : Response.json(UNEXPECTED_ERROR, { status: 405 });
  };
}
