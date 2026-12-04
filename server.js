// server.js
// bermooda's HTTP server: a Remix v3 router (app/router.js) in front, the
// legacy React Router app as its fallback.
//
//   npm run dev     NODE_ENV=development, Vite serves the React app with HMR
//   npm start       NODE_ENV=production, serves the `npm run build` output
//
// Run it through the loader that lets Node import `app/` source:
//   node --import ./scripts/node-loader/register.mjs server.js
//
// Both sides import app/core, app/libs, app/utils and app/emails from the
// same source modules (the React Router build leaves them external, see
// vite.config.js), so bootstrap, registries, caches and schedulers exist once.

import * as http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createRequestHandler } from 'react-router';
import { createRequestListener } from 'remix/node-fetch-server';

import { resolveDevPort } from '#/libs/config/port';
import logger from '#/utils/logger.server';
import { setSocketAddress } from '#/utils/request/index.server';
import { registerBuiltins, whenReady } from '#/core/bootstrap/index.server';

import { createAppRouter } from '#/router';

const ROOT = import.meta.dirname;
const isDevelopment = process.env.NODE_ENV === 'development';

// Register providers, themes and event subscribers once per process, and
// finish async bootstrap (persisted plugins) before taking requests.
registerBuiltins();
await whenReady();

const server = http.createServer();
const listener = isDevelopment
  ? await createDevelopmentListener(server)
  : await createProductionListener();
server.on('request', listener);

const port = resolveDevPort();
// Like react-router-serve: HOST picks the interface, default all of them.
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

async function createProductionListener() {
  const build = await import(
    pathToFileURL(path.join(ROOT, 'build/server/index.js')).href
  );
  const router = createAppRouter({
    fallback: createRequestHandler(build, 'production'),
    clientDir: path.join(ROOT, 'build/client'),
  });
  return toListener(router.fetch);
}

/**
 * Development: Vite (middleware mode, HMR on this server) serves browser
 * modules, and the React Router build is loaded through Vite per request so
 * route edits apply without a restart.
 *
 * @param {http.Server} httpServer
 */
async function createDevelopmentListener(httpServer) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    appType: 'custom',
    server: { middlewareMode: true, ws: { server: httpServer } },
  });
  const router = createAppRouter({
    fallback: async (request) => {
      const build = await vite.ssrLoadModule(
        'virtual:react-router/server-build'
      );
      return createRequestHandler(build, 'development')(request);
    },
  });
  const remix = toListener(router.fetch);
  /** @type {http.RequestListener} */
  return (req, res) => vite.middlewares(req, res, () => remix(req, res));
}
