// app/assets.server.js
// The asset server for Remix pages: compiles browser modules on request
// (`app/**/public/**`, `remix`, `@remix-run/ui`) and serves the Tailwind
// stylesheet that `npm run build:css` writes to build/styles/.
//
// It is mounted at /_assets: /assets is taken by Vite's build output
// (build/client/assets) and by public/assets/images.
//
// The allow lists are a security boundary: anything they match can be
// downloaded by anyone. Browser code lives in `public/` folders, and a
// `public/` module may only import other `public/` modules and the listed
// packages.

import path from 'node:path';

import { createAssetServer } from 'remix/assets';

import logger from '#/utils/logger.server';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE_PATH = '/_assets';
const nodeEnv = process.env.NODE_ENV ?? 'development';
const isDevelopment = nodeEnv === 'development';
const isProduction = nodeEnv === 'production';

/** The browser entry every page loads (`run()` and delegated handlers). */
export const SCRIPT_ENTRY = 'app/ui/public/entry.js';

/** Output of `npm run build:css` (the Tailwind CLI), relative to the root. */
export const STYLESHEET = 'build/styles/app.css';

export const assets = createAssetServer({
  basePath: BASE_PATH,
  rootDir: ROOT,
  mounts: { app: 'app', npm: 'node_modules', styles: 'build/styles' },
  allowFiles: ['app/**/public/**', STYLESHEET],
  allowPackages: ['remix', '@remix-run/ui'],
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
