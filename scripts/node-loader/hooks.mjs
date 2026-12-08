// Synchronous Node module hooks (`module.registerHooks`) for installed themes
// and plugins, registered with `remix/node-tsx` by `./register.mjs`.
//
// The shop's own code runs on Node as it is: imports name their file
// (`#/core/money.server.js`), and `#/*` maps to `app/*` through the `imports`
// field of the shop's package.json. Extensions cannot rely on that field:
// Node resolves a `#` specifier against the importing file's nearest
// package.json, which for `app/themes/<slug>/` is the theme's own, and a
// package's `imports` cannot point outside its folder. So for code under
// `app/themes/*/` and `app/plugins/*/` these hooks keep what themes and plugins
// were written against:
//
//   1. `#/…` specifiers resolve into the shop's `app/`;
//   2. specifiers may leave out the extension or name a directory
//      (`#/core/storefront/sdk`, `./components/page`), probed in
//      {@link EXTENSIONS} order, then `index` + each extension;
//   3. JSON imports need no `with { type: 'json' }`.
//
// `load` also rejects an extension whose package.json lacks
// `"type": "module"` with the fix, and returns first-party sources as text,
// which `remix/node-hmr` needs to watch them for dev restarts.

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Suffixes tried, in order, for a specifier without an extension. */
export const EXTENSIONS = ['.js', '.jsx', '.mjs', '.ts', '.tsx'];

/** Absolute path of the shop's `app/` directory. */
let appDir = fileURLToPath(new URL('../../app/', import.meta.url));

/**
 * Points the hooks at another `app/` directory (tests).
 *
 * @param {string} dir
 */
export function setAppDir(dir) {
  appDir = path.resolve(dir);
  esmPackages.clear();
}

/** @param {string} file */
function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolves a path the way extensions were written against: the file itself,
 * then each of {@link EXTENSIONS}, then `index` + each extension inside a
 * directory.
 *
 * @param {string} file absolute path, with or without an extension
 * @returns {string | null} the matching file, or null
 */
export function probe(file) {
  if (isFile(file)) return file;
  for (const ext of EXTENSIONS) if (isFile(file + ext)) return file + ext;
  for (const ext of EXTENSIONS) {
    const index = path.join(file, `index${ext}`);
    if (isFile(index)) return index;
  }
  return null;
}

/**
 * Whether `url` is source of an installed theme or plugin: a file under an
 * `app/themes/<slug>/` or `app/plugins/<slug>/` folder (the shop's, or another
 * `app/` such as a test's), not inside any `node_modules`.
 *
 * @param {string | undefined} url
 * @returns {boolean}
 */
export function isExtensionSourceUrl(url) {
  if (!url?.startsWith('file:') || url.includes('/node_modules/')) {
    return false;
  }
  return /\/app\/(?:themes|plugins)\/[^/]+\//.test(url);
}

/**
 * @param {string} url
 * @returns {boolean} first-party source: a `file:` URL outside `node_modules`
 */
function isSourceUrl(url) {
  return url.startsWith('file:') && !url.includes('/node_modules/');
}

/**
 * @param {string} specifier
 * @param {{ parentURL?: string, importAttributes?: Record<string, string> }} context
 * @param {(specifier: string, context?: object) => { url: string }} nextResolve
 */
export function resolve(specifier, context, nextResolve) {
  if (!isExtensionSourceUrl(context.parentURL)) {
    return nextResolve(specifier, context);
  }

  /** @type {string | null} */
  let target = null;
  if (specifier.startsWith('#/')) {
    target = probe(path.join(appDir, specifier.slice(2)));
  } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const absolute = path.resolve(
      path.dirname(fileURLToPath(/** @type {string} */ (context.parentURL))),
      specifier
    );
    if (!isFile(absolute)) target = probe(absolute);
  }

  const result = target
    ? { url: pathToFileURL(target).href, shortCircuit: true }
    : nextResolve(specifier, context);

  if (result.url.endsWith('.json') && !context.importAttributes?.type) {
    return {
      ...result,
      importAttributes: { ...context.importAttributes, type: 'json' },
    };
  }
  return result;
}

const EXTENSION_SOURCE = /^(themes|plugins)\/([^/]+)\/.*\.[cm]?[jt]sx?$/;

/** @type {Map<string, boolean>} package.json path → declares "type": "module" */
const esmPackages = new Map();

/**
 * Themes and plugins are ES modules. Node and node-tsx pick the format from
 * the nearest package.json, so a package without `"type": "module"` fails
 * with a bare syntax error. Fail with the fix instead.
 *
 * @param {string} relative path inside app/, POSIX separators
 */
export function assertExtensionIsModule(relative) {
  const match = EXTENSION_SOURCE.exec(relative);
  if (!match) return;
  const [, kind, slug] = match;
  const pkgPath = path.join(appDir, kind, slug, 'package.json');
  let isModule = esmPackages.get(pkgPath);
  if (isModule === undefined) {
    try {
      isModule = JSON.parse(readFileSync(pkgPath, 'utf8')).type === 'module';
    } catch {
      isModule = true; // no package.json: the shop's own (ESM) applies
    }
    esmPackages.set(pkgPath, isModule);
  }
  if (!isModule) {
    throw new Error(
      `app/${kind}/${slug}/package.json must set "type": "module". ` +
        `Update the ${kind.slice(0, -1)}, or add the field yourself ` +
        '(see docs/upgrading/remix-v3.md).'
    );
  }
}

const utf8 = new TextDecoder();

/**
 * Rejects non-ESM extension packages, and returns first-party ES module
 * sources as text (Node's default loader returns bytes for `.js`), which
 * `remix/node-hmr` needs to track the module for dev restarts.
 *
 * @param {string} url
 * @param {{ format?: string }} context
 * @param {(url: string, context?: object) => { format?: string, source?: unknown }} nextLoad
 */
export function load(url, context, nextLoad) {
  const appUrl = pathToFileURL(path.join(appDir, path.sep)).href;
  if (isSourceUrl(url) && url.startsWith(appUrl)) {
    assertExtensionIsModule(url.slice(appUrl.length));
  }

  const result = nextLoad(url, context);
  if (
    !isSourceUrl(url) ||
    result.format !== 'module' ||
    result.source == null ||
    typeof result.source === 'string'
  ) {
    return result;
  }
  return {
    ...result,
    source: utf8.decode(/** @type {Uint8Array} */ (result.source)),
  };
}
