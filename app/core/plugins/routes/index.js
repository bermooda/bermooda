// app/core/plugins/routes/index.js
// The plugin route registry: the admin (`/admin/plugins/<slug>/*`) and
// storefront (`/apps/<slug>/*`) route descriptors of every plugin, and their
// resolution by path. Client-safe.
//
// Server: plugin discovery (`#/core/plugins/registry.server`) registers each
// plugin's `admin/routes/index.server.js` and `storefront/routes/index.server.js`
// descriptors, each with the `Component` of the same path from
// `routes.client.js`. Loaders, actions and server rendering read them here.
// Browser: the React dispatchers render the plugin page again to hydrate it,
// so this module registers the `routes.client.js` descriptors from a Vite
// glob. That glob goes away when the dispatchers move to Remix (Phase 4 and
// 5 of the Remix v3 migration).

/**
 * Normalizes a plugin route splat path for comparison.
 *
 * @param {string|null|undefined} path
 * @returns {string}
 */
export function normalizePluginRoutePath(path) {
  return String(path ?? '')
    .replace(/^\/+|\/+$/g, '')
    .split('?')[0];
}

/**
 * @typedef {{ path?: string, params: Record<string, string> }} PluginRouteMatch
 */

/**
 * Tries to match a registered pattern against a normalized request path.
 * Supports `:name` segment captures and a trailing `*` splat (captured as `splat`).
 *
 * @param {string} pattern
 * @param {string} path
 * @returns {Record<string, string>|null}
 */
function matchPluginRoutePattern(pattern, path) {
  const patternParts = pattern === '' ? [] : pattern.split('/');
  const pathParts = path === '' ? [] : path.split('/');

  /** @type {Record<string, string>} */
  const params = {};
  let patternIndex = 0;
  let pathIndex = 0;

  while (patternIndex < patternParts.length) {
    const part = patternParts[patternIndex];

    if (part === '*') {
      // Trailing splat only — must be the last pattern segment.
      if (patternIndex !== patternParts.length - 1) {
        return null;
      }
      params.splat = pathParts.slice(pathIndex).join('/');
      return params;
    }

    if (pathIndex >= pathParts.length) {
      return null;
    }

    const value = pathParts[pathIndex];
    if (part.startsWith(':') && part.length > 1) {
      params[part.slice(1)] = value;
    } else if (part !== value) {
      return null;
    }

    patternIndex += 1;
    pathIndex += 1;
  }

  if (pathIndex !== pathParts.length) {
    return null;
  }

  return params;
}

/**
 * Resolves a route descriptor from a plugin route registry.
 * Exact path matches win; otherwise the first registered `:param` / trailing `*`
 * pattern that matches is used (registration order).
 *
 * @param {Map<string, Array<{ path?: string }>>} routesByPlugin
 * @param {string} pluginId
 * @param {string|null|undefined} path
 * @returns {(Record<string, unknown> & PluginRouteMatch)|null}
 */
export function resolvePluginRouteDescriptor(routesByPlugin, pluginId, path) {
  const routes = routesByPlugin.get(pluginId);
  if (!routes?.length) return null;

  const normalized = normalizePluginRoutePath(path);

  for (const route of routes) {
    const routePath = normalizePluginRoutePath(route.path);
    if (routePath === normalized) {
      return { ...route, params: {} };
    }
  }

  for (const route of routes) {
    const routePath = normalizePluginRoutePath(route.path);
    const matchedParams = matchPluginRoutePattern(routePath, normalized);
    if (matchedParams) {
      return { ...route, params: matchedParams };
    }
  }

  if (!normalized && routes[0]) {
    return { ...routes[0], params: {} };
  }

  return null;
}

/**
 * @typedef {'admin' | 'storefront'} PluginRouteSurface
 */

/**
 * @typedef {{ path?: string, loader?: Function, action?: Function, Component?: unknown }} PluginRouteDescriptor
 */

/** @type {Record<PluginRouteSurface, Map<string, PluginRouteDescriptor[]>>} */
const routesBySurface = { admin: new Map(), storefront: new Map() };

/**
 * Registers the route descriptors of one plugin for a surface, replacing
 * any registered before. Non-array values register nothing.
 *
 * @param {PluginRouteSurface} surface
 * @param {string} pluginSlug - the plugin folder (`bermooda.slug`)
 * @param {unknown} routes
 * @returns {void}
 */
export function registerPluginRoutes(surface, pluginSlug, routes) {
  if (Array.isArray(routes)) {
    routesBySurface[surface].set(pluginSlug, routes);
  }
}

/**
 * Sets each server route descriptor's `Component` to the one of the client
 * descriptor with the same path (undefined when there is none). Routes keep
 * the server order; client paths without a server descriptor are not added.
 * A `Component` in the server module is ignored: the React dispatchers
 * render the page in the browser too, where only `routes.client.js` loads.
 *
 * @param {unknown} serverRoutes - from `routes/index.server.js`
 * @param {unknown} clientRoutes - from `routes.client.js`
 * @returns {PluginRouteDescriptor[] | undefined} undefined without server routes
 */
export function mergePluginRoutes(serverRoutes, clientRoutes) {
  if (!Array.isArray(serverRoutes)) return undefined;
  /** @type {Map<string, PluginRouteDescriptor>} */
  const clientByPath = new Map();
  for (const route of Array.isArray(clientRoutes) ? clientRoutes : []) {
    const path = normalizePluginRoutePath(route?.path);
    if (!clientByPath.has(path)) clientByPath.set(path, route);
  }
  return serverRoutes.map((route) => {
    const client = clientByPath.get(normalizePluginRoutePath(route?.path));
    return { ...route, Component: client?.Component };
  });
}

/**
 * Resolves an admin route descriptor (`/admin/plugins/<slug>/<path>`).
 *
 * @param {string} pluginSlug
 * @param {string|null|undefined} path - splat path without leading slash
 * @returns {(PluginRouteDescriptor & PluginRouteMatch) | null}
 */
export function resolvePluginAdminRoute(pluginSlug, path) {
  return resolvePluginRouteDescriptor(routesBySurface.admin, pluginSlug, path);
}

/**
 * Resolves a storefront route descriptor (`/apps/<slug>/<path>`).
 *
 * @param {string} pluginSlug
 * @param {string|null|undefined} path - splat path without leading slash
 * @returns {(PluginRouteDescriptor & PluginRouteMatch) | null}
 */
export function resolvePluginStorefrontRoute(pluginSlug, path) {
  return resolvePluginRouteDescriptor(
    routesBySurface.storefront,
    pluginSlug,
    path
  );
}

const CLIENT_ROUTES_MODULE =
  /\/plugins\/([^/]+)\/(admin|storefront)\/routes\.client\.js$/;

/**
 * Registers the descriptors of `routes.client.js` modules from a Vite glob
 * result keyed by `/app/plugins/<slug>/<surface>/routes.client.js`.
 *
 * @param {Record<string, { routes?: unknown, default?: unknown }>} modules
 * @returns {void}
 */
export function registerClientRouteModules(modules) {
  for (const [modulePath, mod] of Object.entries(modules)) {
    const match = CLIENT_ROUTES_MODULE.exec(modulePath);
    if (!match) continue;
    const [, pluginSlug, surface] = match;
    registerPluginRoutes(
      /** @type {PluginRouteSurface} */ (surface),
      pluginSlug,
      mod.routes ?? mod.default
    );
  }
}

/**
 * Clears the registry (tests only).
 *
 * @returns {void}
 */
export function __resetPluginRoutes() {
  routesBySurface.admin.clear();
  routesBySurface.storefront.clear();
}

if (!import.meta.env.SSR) {
  registerClientRouteModules(
    import.meta.glob('#/plugins/*/{admin,storefront}/routes.client.js', {
      eager: true,
    })
  );
}
