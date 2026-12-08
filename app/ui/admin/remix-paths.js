// app/ui/admin/remix-paths.js
// Which admin URLs Remix serves. Every admin page does since Phase 5; a link
// to any other admin URL loads the document (`data-rmx-document`), as it did
// while React Router served the pages that had not moved.

import { routes } from '#/routes';

/** @type {Set<string> | undefined} */
let paths;

/**
 * Whether `href` (a path, with or without query and hash) matches one of
 * `patterns`, where a `:name` segment matches any single segment and an
 * optional `(/*name)` tail matches any further segments.
 *
 * @param {Iterable<string>} patterns
 * @param {string} href
 */
function matchesAdminPattern(patterns, href) {
  const segments = href.split(/[?#]/)[0].split('/');
  for (const pattern of patterns) {
    const tail = pattern.match(/\(\/\*\w*\)$/);
    const parts = (tail ? pattern.slice(0, tail.index) : pattern).split('/');
    if (
      (tail
        ? segments.length >= parts.length
        : parts.length === segments.length) &&
      parts.every(
        (part, index) =>
          part === segments[index] ||
          (part.startsWith(':') && segments[index] !== '')
      )
    ) {
      return true;
    }
  }
  return false;
}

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
