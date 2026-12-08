// server.js
// bermooda's HTTP server: the Remix v3 router (app/router.js).
//
//   npm run dev     NODE_ENV=development (scripts/dev.mjs restarts it on edits)
//   npm start       NODE_ENV=production
//
// Run it through the loader that lets Node import `app/` source:
//   node --import ./scripts/node-loader/register.mjs server.js

import * as http from 'node:http';

import { createRequestListener } from 'remix/node-fetch-server';

import { resolveDevPort } from '#/libs/config/port.js';
import logger from '#/utils/logger.server.js';
import { setSocketAddress } from '#/utils/request/index.server.js';
import { registerBuiltins, whenReady } from '#/core/bootstrap/index.server.js';

import { createAppRouter } from '#/router.js';

// Register providers, themes and event subscribers once per process, and
// finish async bootstrap (persisted plugins) before taking requests.
registerBuiltins();
await whenReady();

const server = http.createServer(toListener(createAppRouter().fetch));

const port = resolveDevPort();
// HOST picks the interface, default all of them.
const host = process.env.HOST || undefined;
server.listen(port, host, () => {
  logger.info(`bermooda listening on http://${host ?? 'localhost'}:${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    logger.info(`${signal} received, closing the server`);
    server.close((error) => {
      if (error) logger.error({ err: error }, 'Server close failed');
      process.exit(error ? 1 : 0);
    });
  });
}

/**
 * Wraps the router for `http.Server`. Each request's socket address is
 * recorded for the rate limiter (`getClientIp`).
 *
 * @param {(request: Request) => Response | Promise<Response>} fetch
 */
function toListener(fetch) {
  /** @type {import('remix/node-fetch-server').FetchHandler} */
  const handler = (request, client) => {
    setSocketAddress(request, client.address);
    return fetch(request);
  };
  return createRequestListener(handler, {
    onError(error) {
      logger.error({ err: error }, 'Unhandled server error');
      return new Response('Internal Server Error', { status: 500 });
    },
  });
}
