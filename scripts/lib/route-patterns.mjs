// Flattens the URL map in app/routes.js (the Remix route map, and the legacy
// React Router config of shops from before Phase 6) into URL patterns. Shared by the migration guardrails
// (admin-visual-baseline, http-contract).

import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * @typedef {{ path?: string, index?: boolean, children?: RouteEntry[] }} RouteEntry
 */

/**
 * Returns every routable pattern (`/admin/products/:id`, `/` for the root
 * index), parents joined, layouts skipped, duplicates removed, in config order.
 *
 * @param {RouteEntry[]} config
 * @returns {string[]}
 */
export function flattenRoutePatterns(config) {
  /** @type {string[]} */
  const out = [];
  /**
   * @param {RouteEntry[]} entries
   * @param {string} parent
   */
  const walk = (entries, parent) => {
    for (const entry of entries) {
      const own = entry.index ? '' : (entry.path ?? '');
      const full = [parent, own].filter(Boolean).join('/');
      if (entry.path != null || entry.index) out.push(`/${full}`);
      if (entry.children) walk(entry.children, full);
    }
  };
  walk(config, '');
  return [...new Set(out)];
}

/**
 * Returns the pattern of every route in a Remix route map (`route()` from
 * `remix/routes`), whatever its method, without duplicates, in map order.
 *
 * @param {object} routeMap
 * @returns {string[]}
 */
export function flattenRouteMap(routeMap) {
  /** @type {string[]} */
  const out = [];
  /** @param {object} node */
  const walk = (node) => {
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object' && 'pattern' in value) {
        // A named wildcard (`*handle`) is written as a param, the way the
        // React Router config wrote the same URL (`:handle`).
        out.push(String(value.pattern).replace(/\*(?=\w)/g, ':'));
      } else if (value && typeof value === 'object') {
        walk(value);
      }
    }
  };
  walk(routeMap);
  return [...new Set(out)];
}

/**
 * Loads app/routes.js from a shop root and flattens its Remix route map
 * (`routes`) and, in a shop from before Phase 6, its React Router config
 * (default export).
 *
 * @param {string} root - shop root directory
 * @returns {Promise<string[]>}
 */
export async function loadRoutePatterns(root) {
  const url = pathToFileURL(path.join(root, 'app/routes.js')).href;
  const { default: config = [], routes } = await import(url);
  return [
    ...new Set([
      ...flattenRoutePatterns(config),
      ...(routes ? flattenRouteMap(routes) : []),
    ]),
  ];
}
