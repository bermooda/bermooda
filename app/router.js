// app/router.js
// The Remix v3 router that serves every request (started by server.js).
//
// Native Remix routes are added here phase by phase. Until a URL has moved,
// it falls through to the legacy React Router app via `fallback`
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md).

import { compression } from 'remix/middleware/compression';
import { logger as accessLog } from 'remix/middleware/logger';
import { staticFiles } from 'remix/middleware/static';
import { createRouter } from 'remix/router';

import logger from '#/utils/logger.server';
import { errorMiddleware } from '#/libs/error/middleware.server';

/** Vite fingerprints everything under `build/client/assets/`. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const ONE_HOUR = 'public, max-age=3600';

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
    compression(),
    errorMiddleware(),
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

  return createRouter({
    middleware,
    defaultHandler: ({ request }) => fallback(request),
  });
}
