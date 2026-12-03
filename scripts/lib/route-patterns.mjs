// Flattens the React Router route config in app/routes.js into URL patterns.
// Shared by the migration guardrails (admin-visual-baseline, http-contract).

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
 * Loads app/routes.js from a shop root and flattens it.
 *
 * @param {string} root - shop root directory
 * @returns {Promise<string[]>}
 */
export async function loadRoutePatterns(root) {
  const url = pathToFileURL(path.join(root, 'app/routes.js')).href;
  const { default: config } = await import(url);
  return flattenRoutePatterns(config);
}
