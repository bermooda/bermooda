// server.js
// bermooda's HTTP server: the Remix v3 router (app/router.js).
//
//   npm run dev     NODE_ENV=development (scripts/dev.mjs restarts it on edits)
//   npm start       NODE_ENV=production
//
// Run it through the loader that lets Node import `app/` source:
//   node --import ./scripts/node-loader/register.mjs server.js

// First: it stops a production start with settings the shop cannot run on,
// before the modules below fail on them one at a time.
import '#/libs/config/check.server.js';
import { serve } from 'remix/node-fetch-server';

import { resolveDevPort } from '#/libs/config/port.js';
import logger from '#/utils/logger.server.js';
import { setSocketAddress } from '#/utils/request/index.server.js';
import { registerBuiltins, whenReady } from '#/core/bootstrap/index.server.js';
import { warnAboutOpenSettings } from '#/core/bootstrap/open-settings.server.js';

import { createAppRouter } from '#/router.js';

/** How long a shutdown waits for in-flight requests before cutting them. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

// Register providers, themes and event subscribers once per process, and
// finish async bootstrap (persisted plugins) before taking requests.
registerBuiltins();
await whenReady();
await warnAboutOpenSettings();

const router = createAppRouter();

const server = await serve({
  port: resolveDevPort(),
  // HOST picks the interface, default all of them.
  hostname: process.env.HOST || undefined,
  fetch(request, client) {
    // The socket address, for the rate limiter (`getClientIp`).
    setSocketAddress(request, client.address);
    return router.fetch(request);
  },
  onError(error) {
    logger.error({ err: error }, 'Unhandled server error');
    return new Response('Internal Server Error', { status: 500 });
  },
});
logger.info(`bermooda listening on ${server.url.origin}`);

// The first signal stops taking connections, closes idle keep-alive ones and
// lets in-flight requests finish; a second signal, or the timeout, cuts them.
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    if (stopping) {
      void server.stop(true);
      return;
    }
    stopping = true;
    logger.info(
      `${signal} received, closing the server (${server.pendingRequests} requests in flight)`
    );
    setTimeout(() => void server.stop(true), SHUTDOWN_TIMEOUT_MS).unref();
    server.stop().then(
      () => process.exit(0),
      (error) => {
        logger.error({ err: error }, 'Server close failed');
        process.exit(1);
      }
    );
  });
}
