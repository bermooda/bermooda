// app/ui/admin/remix-paths.js
// Which admin URLs Remix serves. While the admin moves group by group, a
// link from a Remix page to a page React Router still serves must load the
// document (`data-rmx-document`): a client navigation would render the React
// page's HTML without its scripts.

import { matchesAdminPattern } from '#/components/admin/nav-config/remix-pages';

import { routes } from '#/routes';

/** @type {Set<string> | undefined} */
let paths;

/**
 * The GET patterns under `routes.admin` (params as `:name`).
 *
 * @param {Record<string, any>} node
 * @param {Set<string>} into
 */
function collect(node, into) {
  for (const value of Object.values(node)) {
    if (!value || typeof value !== 'object') continue;
    if (typeof value.method === 'string') {
      if (value.method === 'GET') into.add(String(value.pattern));
    } else {
      collect(value, into);
    }
  }
  return into;
}

/**
 * Whether Remix serves the admin page at `href` (a path without query).
 *
 * @param {string} href
 */
export function isRemixAdminPath(href) {
  paths ??= collect(routes.admin, new Set());
  return matchesAdminPattern(paths, href);
}

/**
 * Props for a link to `href` from a Remix admin page: `data-rmx-document`
 * when React Router serves it.
 *
 * @param {string} href
 * @returns {{ 'data-rmx-document'?: '' }}
 */
export function adminLinkProps(href) {
  if (!href.startsWith('/admin') || isRemixAdminPath(href)) return {};
  return { 'data-rmx-document': '' };
}
