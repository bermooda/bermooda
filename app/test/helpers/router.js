// app/test/helpers/router.js
// Sends test requests through the app router, the way server.js does.

import { createAppRouter } from '#/router.js';

const ORIGIN = 'http://shop.test';

/** @type {import('remix/router').Router | undefined} */
let router;

/**
 * Fetches `path` from the app router (all middleware and native handlers).
 * Admin requests (React Router) get a `404` from a stand-in for the fallback,
 * with `X-Fallback: react-router`; URLs nothing handles get a stand-in for
 * the storefront 404 page, with `X-Not-Found: storefront`.
 *
 * Call it after `vi.mock()` setup: the router imports every handler module.
 *
 * @param {string | Request} path - path and query, e.g.
 *   `/api/v1/catalog?page=2`, or a whole request (sent as is)
 * @param {RequestInit & { json?: unknown }} [init] - `json` is sent as a JSON body
 * @returns {Promise<Response>}
 */
export function fetchApp(path, { json, headers, ...init } = {}) {
  router ??= createAppRouter({
    fallback: () =>
      new Response('React Router fallback', {
        status: 404,
        headers: { 'X-Fallback': 'react-router' },
      }),
    notFound: () =>
      new Response('Storefront 404', {
        status: 404,
        headers: { 'X-Not-Found': 'storefront' },
      }),
  });
  if (path instanceof Request) return router.fetch(path);

  /** @type {RequestInit} */
  const requestInit = { ...init, headers: new Headers(headers) };
  if (json !== undefined) {
    requestInit.body = JSON.stringify(json);
    requestInit.headers.set('Content-Type', 'application/json');
    requestInit.method ??= 'POST';
  }
  return router.fetch(new Request(new URL(path, ORIGIN), requestInit));
}
