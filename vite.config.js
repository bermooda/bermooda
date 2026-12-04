import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

import { collectExtensionRuntimeDependencyNames } from './app/core/extensions/deps.server.js';
import { resolveDevPort } from './app/libs/config/port.js';
import { syncExtensionTwSources } from './scripts/sync-extension-tw-sources.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = resolveDevPort();

/**
 * Theme/plugin packages may ship deps only under
 * `app/{themes,plugins}/<slug>/node_modules`. Vite's SSR default externalizes
 * `node_modules`, and the server runtime resolves from `build/server/` (shop
 * root) — so nested extension deps must be forced into the server bundle.
 */
const extensionNoExternal = collectExtensionRuntimeDependencyNames(
  path.resolve(__dirname, 'app')
);

/**
 * Keep Tailwind's extension scan cache in sync before CSS is compiled.
 * See scripts/sync-extension-tw-sources.mjs.
 *
 * @returns {import('vite').Plugin}
 */
function extensionTwSourcesPlugin() {
  return {
    name: 'bermooda-extension-tw-sources',
    buildStart() {
      syncExtensionTwSources();
    },
    configureServer() {
      syncExtensionTwSources();
    },
  };
}

const APP_DIR = path.resolve(__dirname, 'app');
const CONFIG_FILE = path.resolve(__dirname, 'bermooda.config.js');

/**
 * Specifiers of the modules the React Router server code shares with
 * server.js: app/core, app/libs, app/utils, app/emails and bermooda.config.js.
 */
const SHARED_SPECIFIER =
  /^#(?:\/(?:core|libs|utils|emails)\/|bermooda\.config$)/;

/**
 * Keeps the shared modules out of the React Router server build and out of
 * Vite's dev SSR module graph: Node imports them, through the same
 * `#/…` specifiers server.js uses (scripts/node-loader/), so bootstrap,
 * registries, caches and schedulers exist once per process, not once per
 * side. The browser build resolves them to files as before.
 *
 * Vite skips its builtin check for specifiers that match an alias, so the
 * shared ones are left out of the `#/` alias and resolved here instead.
 *
 * @returns {import('vite').Plugin}
 */
function sharedServerGraphPlugin() {
  return {
    name: 'bermooda-shared-server-graph',
    enforce: 'pre',
    // Dev SSR hands builtins to Node's import() instead of loading them.
    // Builtins set here replace Vite's defaults, so Node's are listed too.
    configEnvironment(name) {
      if (name !== 'ssr') return;
      return {
        resolve: {
          builtins: [...builtinModules, /^node:/, SHARED_SPECIFIER],
        },
      };
    },
    resolveId(id, importer) {
      if (!SHARED_SPECIFIER.test(id)) return null;
      if (this.environment.name === 'ssr') return { id, external: true };
      const file =
        id === '#bermooda.config'
          ? CONFIG_FILE
          : path.join(APP_DIR, id.slice(2));
      return this.resolve(file, importer, { skipSelf: true });
    },
  };
}

export default defineConfig({
  plugins: [
    extensionTwSourcesPlugin(),
    sharedServerGraphPlugin(),
    reactRouter(),
    tailwindcss(),
  ],
  server: {
    port,
    // Fail loudly if PORT is taken instead of silently binding another port
    // (which would desync config.baseUrl / better-auth trusted origins).
    strictPort: true,
  },
  resolve: {
    alias: [
      // `#/…` → app/, except the shared modules (sharedServerGraphPlugin).
      {
        find: /^#\/(?!(?:core|libs|utils|emails)\/)/,
        replacement: `${APP_DIR}/`,
      },
    ],
    // Prefer the shop's React when themes/plugins also nest a copy via peers.
    dedupe: ['react', 'react-dom', 'react-router', 'react-router/dom'],
  },
  ssr: {
    noExternal: extensionNoExternal,
  },
});
