// Spike B — remix/assets + render middleware + a theme-folder client entry.
//
//   npx tailwindcss -i app/styles/app.css -o build/spike/app.css --minify
//   node --import ./spikes/remix-v3/runtime/register.mjs spikes/remix-v3/assets/server.jsx
//
// Set SPIKE_PROD=1 for fingerprinted + minified assets.

import { cpSync, mkdirSync } from 'node:fs';
import * as http from 'node:http';
import path from 'node:path';

import { createAssetServer } from 'remix/assets';
import { ImportMap } from 'remix/component/server';
import { render } from 'remix/middleware/render';
import { staticFiles } from 'remix/middleware/static';
import { createRequestListener } from 'remix/node-fetch-server';
import { createRouter } from 'remix/router';
import { get, route } from 'remix/routes';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const PROD = process.env.SPIKE_PROD === '1';

// Install the fixture island inside the real installed theme folder so its
// imports resolve against app/themes/default/node_modules.
const THEME_PUBLIC = path.join(ROOT, 'app/themes/default/public');
mkdirSync(THEME_PUBLIC, { recursive: true });
cpSync(path.join(import.meta.dirname, 'fixtures/theme-public'), THEME_PUBLIC, {
  recursive: true,
});
const { PriceBadge } = await import(path.join(THEME_PUBLIC, 'price-badge.jsx'));

const assets = createAssetServer({
  rootDir: ROOT,
  basePath: '/assets',
  mounts: { app: 'app', npm: 'node_modules', spikes: 'spikes' },
  allowFiles: [
    'spikes/remix-v3/assets/public/**',
    'app/themes/*/public/**',
    // Nested extension deps are not covered by allowPackages (root node_modules only).
    'app/themes/*/node_modules/@stripe/stripe-js/**',
    'app/core/currency/format.js',
  ],
  allowPackages: ['remix', '@stripe/stripe-js'],
  watch: !PROD,
  fingerprint: PROD,
  minify: PROD,
  onError: (error) => console.error('[assets]', error),
});

const entry = await assets.getScriptEntry(
  'spikes/remix-v3/assets/public/entry.js'
);

function Document(handle) {
  return () => (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Spike B</title>
        <link rel="stylesheet" href="/app.css" />
        <ImportMap value={entry.importMap} />
        {entry.preloads.map((href) => (
          <link key={href} rel="modulepreload" href={href} />
        ))}
        <script type="module" src={entry.href} />
      </head>
      <body class="p-8 font-sans">{handle.props.children}</body>
    </html>
  );
}

const routes = route({ home: get('/'), assets: get('/assets/*path') });

const router = createRouter({
  middleware: [
    staticFiles(path.join(ROOT, 'build/spike'), {
      index: false,
      filter: (p) => p.endsWith('.css'),
    }),
    render({ assets }),
  ],
});

router.map(
  routes.assets,
  async ({ request }) =>
    (await assets.fetch(request)) ?? new Response('Not Found', { status: 404 })
);
router.map(routes.home, (context) =>
  context.render(
    <Document>
      <h1 class="mb-4 text-2xl font-semibold">Spike B</h1>
      <PriceBadge cents={1999} currency="EUR" />
    </Document>
  )
);

const port = Number(process.env.SPIKE_PORT ?? 4401);
http.createServer(createRequestListener(router.fetch)).listen(port, () => {
  console.log(`spike B on http://localhost:${port} (${PROD ? 'prod' : 'dev'})`);
});
