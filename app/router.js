// app/router.js
// The Remix v3 router that serves every request (started by server.js).
//
// Native Remix routes are added here phase by phase: `routes` (app/routes.js)
// names the URLs, and each handler module under app/routes/ default-exports
// the controller for its node. Admin URLs no page handles get the plain 404
// page; every other URL nothing handles gets the storefront theme's.

import { fileURLToPath } from 'node:url';
import { constants as zlib } from 'node:zlib';

import { compression } from 'remix/middleware/compression';
import { cop } from 'remix/middleware/cop';
import { csp } from 'remix/middleware/csp';
import { logger as accessLog } from 'remix/middleware/logger';
import { render } from 'remix/middleware/render';
import { staticFiles } from 'remix/middleware/static';
import { createRouter, RequestMethods } from 'remix/router';

import config from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
import { getTrustedOrigins } from '#/libs/auth/shared/index.server.js';
import { bodyLimit } from '#/libs/body-limit.server.js';
import { errorMiddleware } from '#/libs/error/middleware.server.js';
import { responseHeaders } from '#/libs/security-headers.server.js';

import { assets } from '#/assets.server.js';
import { routes } from '#/routes.js';
import * as adminPublic from '#/routes/admin/_public-layout.js';
import * as adminSignedIn from '#/routes/admin/_signed-in-layout.js';
import * as adminApi from '#/routes/api/admin/v1/_layout.js';
import setupStatus from '#/routes/api/admin/v1/setup.js';
import setupAdmin from '#/routes/api/admin/v1/setup/admin.js';
import setupApiKey from '#/routes/api/admin/v1/setup/api-key.js';
import * as storefrontApi from '#/routes/api/v1/_layout.js';
import adminAuth from '#/routes/auth/admin/index.js';
import customerAuth from '#/routes/auth/customer/index.js';
import devUi from '#/routes/dev/ui.js';
import health from '#/routes/health.js';
import robots from '#/routes/robots.js';
import sitemap from '#/routes/sitemap.js';
import * as storefront from '#/routes/storefront/_layout.js';
import setCurrency from '#/routes/storefront/api/set-currency/index.js';
import setLocale from '#/routes/storefront/api/set-locale/index.js';
import webhook from '#/routes/webhooks/$provider.js';
import { renderErrorPage, renderNotFoundPage } from '#/ui/page.server.jsx';
import { renderStorefrontNotFound } from '#/ui/storefront/page.server.jsx';

/** Files served as they are: the favicon and the logos. */
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const ONE_HOUR = 'public, max-age=3600';

/**
 * Brotli quality for on-the-fly compression. zlib defaults to 11, which takes
 * ~300 ms for the 180 KB client entry on every request and delays hydration.
 * 4 is what Express `compression` (react-router-serve) used: as fast as gzip,
 * and smaller.
 */
export const BROTLI_QUALITY = 4;

/** Headers every response gets, unless its handler set its own. */
export const SECURITY_HEADERS = {
  // Scripts and styles only run with their declared type.
  'X-Content-Type-Options': 'nosniff',
  // Other sites see the origin, never the path and query (tokens, orders).
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/**
 * HSTS for shops served over HTTPS: browsers use HTTPS for this host for a
 * year. Subdomains are left out, since they may be other services.
 */
export const STRICT_TRANSPORT_SECURITY = 'max-age=31536000';

/**
 * Adds `SECURITY_HEADERS` to every response: pages, `/_assets`, `public/`,
 * the APIs, redirects and error pages. `/admin` responses also get
 * `X-Frame-Options: DENY` (with `adminFrameProtection`, no site can frame the
 * admin: clickjacking). `Strict-Transport-Security` is sent when the shop is
 * served over HTTPS: `baseUrl` is `https://` (TLS ends at a proxy, which the
 * app cannot see), or the request itself came over TLS. Browsers ignore HSTS
 * on plain-HTTP responses.
 *
 * @param {object} [options]
 * @param {string} [options.baseUrl] the shop's public URL
 * @returns {import('remix/router').Middleware}
 */
export function securityHeaders({ baseUrl = config.baseUrl } = {}) {
  const httpsShop = URL.parse(baseUrl)?.protocol === 'https:';
  const hsts = { 'Strict-Transport-Security': STRICT_TRANSPORT_SECURITY };
  const admin = { 'X-Frame-Options': 'DENY' };

  return responseHeaders(({ url }) => ({
    ...SECURITY_HEADERS,
    ...(httpsShop || url.protocol === 'https:' ? hsts : {}),
    ...(isAdminPath(url.pathname) ? admin : {}),
  }));
}

/**
 * `Content-Security-Policy: frame-ancestors 'none'` on admin pages, so no
 * site can frame the admin (clickjacking). Remix's `csp` middleware adds it
 * to HTML responses only (where it applies), next to any policy a page sets
 * itself.
 *
 * @returns {import('remix/router').Middleware}
 */
export function adminFrameProtection() {
  const policy = csp({ policy: { frameAncestors: ["'none'"] } });
  return (context, next) =>
    isAdminPath(context.url.pathname) ? policy(context, next) : next();
}

/**
 * Unsafe requests (POST, PUT, PATCH, DELETE) that skip the cross-origin
 * check: payment and carrier webhooks, which providers send from their own
 * servers.
 */
const CROSS_ORIGIN_BYPASS = ['POST /webhooks/{provider}'];

/**
 * Rejects unsafe cross-origin browser requests (CSRF) with `403`, before any
 * handler runs: a form on another site cannot post to the admin, the cart or
 * the account pages with the visitor's cookies. Browsers say where a request
 * comes from (`Sec-Fetch-Site`, else `Origin`); requests without either, such
 * as API clients, webhooks and `curl`, pass. `baseUrl` (and in development the
 * LAN address) counts as same-origin, like better-auth's trusted origins.
 *
 * @returns {import('remix/router').Middleware}
 */
export function crossOriginProtection() {
  return cop({
    trustedOrigins: getTrustedOrigins().flatMap(toOrigin),
    insecureBypassPatterns: CROSS_ORIGIN_BYPASS,
    onDeny(reason, context) {
      logger.warn(
        {
          reason,
          method: context.request.method,
          path: context.url.pathname,
          origin: context.headers.get('Origin'),
          secFetchSite: context.headers.get('Sec-Fetch-Site'),
        },
        'Cross-origin request rejected'
      );
      return new Response('Forbidden: cross-origin request', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    },
  });
}

/** Largest request body (forms, JSON, webhooks): 1 MiB. */
export const MAX_BODY_SIZE = 1024 * 1024;

/** Largest request body of the routes that take file uploads: 20 MiB. */
export const MAX_UPLOAD_SIZE = 20 * 1024 * 1024;

/**
 * The routes that take files: product images, the SEO image, CSV imports
 * (a form upload, or JSON in the admin API), media in the admin API, and
 * plugin admin pages, whose actions read their own bodies.
 */
const UPLOAD_ROUTES = [
  routes.admin.products.$id.action,
  routes.admin.settings.action,
  routes.admin.import.action,
  routes.admin.plugins.$pluginId.action,
  routes.api.admin.v1.media.create,
  routes.api.admin.v1.imports.create,
];

/**
 * Answers a request whose body is larger than its route allows with `413`,
 * before a handler reads more of it than the limit (see `bodyLimit`): Node
 * would otherwise buffer whole bodies of any size for `request.formData()`
 * and `request.json()`. The connection is closed, so Node does not read the
 * rest of the body.
 *
 * @returns {import('remix/router').Middleware}
 */
export function requestBodyLimit() {
  return bodyLimit({
    maxSize: MAX_BODY_SIZE,
    routes: UPLOAD_ROUTES.map((route) => [route, MAX_UPLOAD_SIZE]),
    onReject(context, limit) {
      logger.warn(
        {
          method: context.method,
          path: context.url.pathname,
          contentLength: context.headers.get('Content-Length'),
          limit,
        },
        'Request body too large'
      );
      return new Response('Content Too Large', {
        status: 413,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Connection': 'close',
        },
      });
    },
  });
}

/**
 * Creates the app router.
 *
 * @param {object} [options]
 * @param {string} [options.publicDir] Static files to serve at the root
 *   (`public/`).
 * @param {import('remix/router').RequestHandler} [options.notFound] Answers
 *   the URLs nothing handles. Defaults to the storefront theme's 404 page.
 * @returns {import('remix/router').Router}
 */
export function createAppRouter({
  publicDir = PUBLIC_DIR,
  notFound = renderStorefrontNotFoundPage,
} = {}) {
  /** @type {import('remix/router').Middleware[]} */
  const middleware = [
    accessLog({
      format: '%method %path %status %contentLength - %duration ms',
      colors: false,
      log: (line) => logger.info(line),
    }),
    securityHeaders(),
    adminFrameProtection(),
    compression({
      brotli: { params: { [zlib.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } },
    }),
    errorMiddleware({ renderHtml: renderErrorPage }),
    crossOriginProtection(),
    requestBodyLimit(),
    staticFiles(publicDir, { cacheControl: ONE_HOUR, index: false }),
    // `context.render` for Remix pages, resolving islands (`clientEntry`) to
    // script URLs through the asset server.
    render({ assets }),
  ];

  const router = createRouter({ middleware, defaultHandler: notFound });

  // Admin URLs no page handles get the plain 404 page, not the storefront
  // theme's. Every admin route is more specific.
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
 * Whether `pathname` is the admin's (`/admin` and below).
 *
 * @param {string} pathname
 */
function isAdminPath(pathname) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

/**
 * `scheme://host[:port]` of `url`, or nothing for a value that is not a URL.
 *
 * @param {string} url
 * @returns {string[]}
 */
function toOrigin(url) {
  const origin = URL.parse(url)?.origin;
  return origin && origin !== 'null' ? [origin] : [];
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
