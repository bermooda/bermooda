// app/assets.server.js
// The asset server for Remix pages: compiles browser modules on request
// (`app/**/public/**`, `remix`, `@remix-run/ui`, and the `browserPackages`
// of installed themes and plugins) and serves the Tailwind
// stylesheet that `npm run build:css` writes to build/styles/.
//
// It is mounted at /_assets: /assets is taken by Vite's build output
// (build/client/assets) and by public/assets/images.
//
// The allow lists are a security boundary: anything they match can be
// downloaded by anyone. Browser code lives in `public/` folders, and a
// `public/` module may only import other `public/` modules and the listed
// packages.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { createAssetServer } from 'remix/assets';

import logger from '#/utils/logger.server';
import { listExtensions } from '#/core/extensions/discovery.server';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE_PATH = '/_assets';
const nodeEnv = process.env.NODE_ENV ?? 'development';
const isDevelopment = nodeEnv === 'development';
const isProduction = nodeEnv === 'production';

/** The browser entry every page loads (`run()` and delegated handlers). */
export const SCRIPT_ENTRY = 'app/ui/public/entry.js';

/** Output of `npm run build:css` (the Tailwind CLI), relative to the root. */
export const STYLESHEET = 'build/styles/app.css';

/** Packages every page may load: the component runtime and the UI kit's. */
const CORE_BROWSER_PACKAGES = ['remix', '@remix-run/ui'];

/**
 * Where the npm packages installed themes and plugins load in the browser
 * are, from their `package.json` `bermooda.browserPackages` (e.g.
 * `@stripe/stripe-js` for a payment island). A package resolves the way Node
 * resolves it from the extension: usually its own `node_modules`, which
 * `allowPackages` does not search, so the package folder and those of its
 * dependencies go in `allowFiles`; a package found in the shop's
 * `node_modules` goes in `allowPackages`. A declared package that is not
 * installed is logged and left out (`allowPackages` would refuse to start).
 *
 * @param {import('#/core/extensions/discovery.server').DiscoveredExtension[]} [extensions]
 * @param {string} [rootDir]
 * @returns {{ packages: string[], directories: string[] }}
 */
export function listExtensionBrowserPackages(
  extensions = [...listExtensions('themes'), ...listExtensions('plugins')],
  rootDir = ROOT
) {
  const rootModules = path.join(rootDir, 'node_modules');
  const packages = new Set();
  const directories = new Set();
  for (const { dir, folder, pkg } of extensions) {
    const declared = pkg?.bermooda?.browserPackages;
    if (!Array.isArray(declared)) continue;
    const queue = declared
      .filter((name) => typeof name === 'string' && name.trim())
      .map((name) => ({ name: name.trim(), from: dir }));
    while (queue.length > 0) {
      const { name, from } = queue.shift();
      const packageDir = resolvePackageDir(name, from, rootDir);
      if (!packageDir) {
        logger.warn(
          { extension: folder, package: name },
          'Browser package is not installed; its islands cannot load'
        );
        continue;
      }
      if (path.dirname(packageDir).startsWith(rootModules)) {
        packages.add(name);
        continue;
      }
      if (directories.has(packageDir)) continue;
      directories.add(packageDir);
      const manifest = JSON.parse(
        readFileSync(path.join(packageDir, 'package.json'), 'utf8')
      );
      for (const dependency of Object.keys(manifest.dependencies ?? {})) {
        queue.push({ name: dependency, from: packageDir });
      }
    }
  }
  return { packages: [...packages].sort(), directories: [...directories] };
}

/**
 * The folder of package `name` as Node resolves it from `fromDir`: the
 * nearest `node_modules/<name>` up to `rootDir`.
 *
 * @param {string} name
 * @param {string} fromDir
 * @param {string} rootDir
 * @returns {string | null}
 */
function resolvePackageDir(name, fromDir, rootDir) {
  let dir = fromDir;
  while (true) {
    const candidate = path.join(dir, 'node_modules', name);
    if (existsSync(path.join(candidate, 'package.json'))) return candidate;
    if (dir === rootDir || path.dirname(dir) === dir) return null;
    dir = path.dirname(dir);
  }
}

/**
 * An `allowFiles` glob for everything under `dir`. A path without glob
 * syntax would match the folder's descendants, but a scoped package's `@`
 * counts as glob syntax, so the path is escaped and globbed.
 *
 * @param {string} dir
 */
function globDescendants(dir) {
  return `${dir.replace(/[*?[\]{}()!+@]/g, '\\$&')}/**`;
}

const extensionBrowserPackages = listExtensionBrowserPackages();

export const assets = createAssetServer({
  basePath: BASE_PATH,
  rootDir: ROOT,
  mounts: { app: 'app', npm: 'node_modules', styles: 'build/styles' },
  allowFiles: [
    'app/**/public/**',
    STYLESHEET,
    ...extensionBrowserPackages.directories.map(globDescendants),
  ],
  allowPackages: [
    ...new Set([
      ...CORE_BROWSER_PACKAGES,
      ...extensionBrowserPackages.packages,
    ]),
  ],
  denyFiles: [
    'app/**/*.test.*',
    'app/**/*.server.*',
    // The UI kit fixtures (/dev/ui) are not mapped in production.
    ...(isProduction ? ['app/ui/fixtures/**'] : []),
  ],
  watch: isDevelopment,
  fingerprint: isProduction,
  minify: !isDevelopment,
  sourceMaps: isDevelopment ? 'external' : undefined,
  scripts: {
    define: { 'process.env.NODE_ENV': JSON.stringify(nodeEnv) },
  },
  onError(error) {
    logger.error({ err: error }, 'Asset compilation failed');
    return new Response('Internal Server Error', { status: 500 });
  },
});

/**
 * Whether a request is for the asset server (the router's `/_assets/*` route).
 *
 * @param {URL} url
 */
export function isAssetUrl(url) {
  return url.pathname.startsWith(`${BASE_PATH}/`);
}

/**
 * The script entry and stylesheet `Document` needs. Call it per request: in
 * development the result changes as files change (the asset server caches it
 * in between).
 *
 * @returns {Promise<import('#/ui/document').DocumentAssets>}
 */
export async function getDocumentAssets() {
  const [scriptEntry, stylesheetHref] = await Promise.all([
    assets.getScriptEntry(SCRIPT_ENTRY),
    getStylesheetHref(),
  ]);
  return { scriptEntry, stylesheetHref };
}

let warnedMissingStylesheet = false;

/**
 * The stylesheet URL. Before the first `npm run build:css` the file does not
 * exist; pages then render unstyled with a warning instead of failing.
 */
async function getStylesheetHref() {
  try {
    return await assets.getHref(STYLESHEET);
  } catch (error) {
    if (!warnedMissingStylesheet) {
      warnedMissingStylesheet = true;
      logger.warn(
        { err: error },
        `${STYLESHEET} is missing: run \`npm run build:css\``
      );
    }
    return `${BASE_PATH}/styles/app.css`;
  }
}
