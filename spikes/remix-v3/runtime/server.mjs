// Spike A — Remix v3 server in front of the existing React Router build.
//
//   npm run build   # React Router build (fallback)
//   node --env-file=.env --import ./spikes/remix-v3/runtime/register.mjs \
//        spikes/remix-v3/runtime/server.mjs
//
// Native Remix routes import `app/` from source. The React Router fallback is
// loaded from `build/server/index.js`. GET /__spike/state reports whether both
// sides share one module graph (one plugin/theme registry) or two.

import * as http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createRequestHandler } from 'react-router';
import { compression } from 'remix/middleware/compression';
import { staticFiles } from 'remix/middleware/static';
import { createRequestListener } from 'remix/node-fetch-server';
import { createRouter } from 'remix/router';
import { get, route } from 'remix/routes';

import { adminAuth } from '#/libs/auth/admin/index.server';
import prisma from '#/libs/prisma.server';
import { registerBuiltins, whenReady } from '#/core/bootstrap/index.server';
import { listRegisteredPlugins } from '#/core/plugins/index.server';
import { resolveActiveTheme } from '#/core/themes/index.server';

import { stats } from './hooks.mjs';

const t0 = performance.now();
registerBuiltins();
await whenReady();
const bootMs = Math.round(performance.now() - t0);

const ROOT = path.resolve(import.meta.dirname, '../../..');
const build = await import(
  pathToFileURL(path.join(ROOT, 'build/server/index.js')).href
);
const reactRouterHandler = createRequestHandler(build, 'production');

const routes = route({
  spikeState: get('/__spike/state'),
  health: get('/__spike/health'),
});

const router = createRouter({
  // Everything not claimed natively falls through to React Router.
  defaultHandler: ({ request }) => reactRouterHandler(request),
  middleware: [
    compression(),
    staticFiles(path.join(ROOT, 'build/client'), {
      cacheControl: 'public, max-age=31536000, immutable',
      index: false,
    }),
    staticFiles(path.join(ROOT, 'public'), { index: false }),
  ],
});

router.map(routes.spikeState, async () => {
  const theme = await resolveActiveTheme();
  return Response.json({
    bootMs,
    hookStats: stats,
    nativeSide: {
      plugins: listRegisteredPlugins().map((p) => p.id),
      activeTheme: theme?.id ?? null,
      products: await prisma.product.count(),
      betterAuthHandler: typeof adminAuth?.handler,
    },
  });
});

router.map(routes.health, async () =>
  Response.json({ status: 'ok', users: await prisma.user.count() })
);

const port = Number(process.env.SPIKE_PORT ?? 4400);
http
  .createServer(createRequestListener(router.fetch))
  .listen(port, () =>
    console.log(`spike server on http://localhost:${port} (boot ${bootMs}ms)`)
  );
