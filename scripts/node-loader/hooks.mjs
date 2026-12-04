// Synchronous Node module hooks (`module.registerHooks`) that let today's
// Vite-flavored `app/` source run directly on Node, with `remix/node-tsx`
// transforming JSX. Registered by `./register.mjs`. In-thread hooks compose
// with node-tsx and `remix/node-hmr`, which use the same API.
//
// They cover the Vite-only features `app/` still relies on:
//   1. `#/…` aliases (Vite `resolve.alias`)
//   2. extensionless and directory-index specifiers
//   3. JSON imports without `with { type: 'json' }`
//   4. `import.meta.glob` and `import.meta.env.{SSR,DEV,PROD}`
//
// Temporary: Phase 6 of the Remix v3 migration codemods imports to explicit
// extensions, maps `#/*` through package.json "imports" and replaces the globs
// with runtime discovery, then deletes this folder
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md).

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Suffixes tried, in order, for a specifier without an extension. */
export const EXTENSIONS = ['.js', '.jsx', '.mjs', '.ts', '.tsx'];

const IMPORT_GLOB_URL = new URL('./import-glob.mjs', import.meta.url).href;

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
 * Resolves a path the way Vite does: the file itself, then each of
 * {@link EXTENSIONS}, then `index` + each extension inside a directory.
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
 * Whether `url` is first-party source (not inside any `node_modules`), which
 * is the only code written against Vite's resolution rules.
 *
 * @param {string | undefined} url
 * @returns {boolean}
 */
function isSourceUrl(url) {
  return Boolean(url?.startsWith('file:') && !url.includes('/node_modules/'));
}

/**
 * @param {string} specifier
 * @param {{ parentURL?: string, importAttributes?: Record<string, string> }} context
 * @param {(specifier: string, context?: object) => { url: string }} nextResolve
 */
export function resolve(specifier, context, nextResolve) {
  /** @type {string | null} */
  let target = null;
  if (specifier.startsWith('#/')) {
    target = probe(path.join(appDir, specifier.slice(2)));
  } else if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    isSourceUrl(context.parentURL)
  ) {
    const absolute = path.resolve(
      path.dirname(fileURLToPath(/** @type {string} */ (context.parentURL))),
      specifier
    );
    if (!isFile(absolute)) target = probe(absolute);
  }

  const result = target
    ? { url: pathToFileURL(target).href, shortCircuit: true }
    : nextResolve(specifier, context);

  if (
    result.url.endsWith('.json') &&
    !context.importAttributes?.type &&
    isSourceUrl(context.parentURL)
  ) {
    return {
      ...result,
      importAttributes: { ...context.importAttributes, type: 'json' },
    };
  }
  return result;
}

const GLOB_CALL = /\bimport\.meta\.glob\(/g;
const ENV_FLAG = /\bimport\.meta\.env\.(SSR|DEV|PROD)\b/g;

/**
 * Rewrites Vite's compile-time `import.meta` features into plain JavaScript:
 * `import.meta.glob(…)` becomes an awaited call of {@link importGlob} (all call
 * sites are top-level, so top-level await is fine), and the
 * `import.meta.env` flags become literals. The helper import is put on the
 * first line so stack-trace line numbers do not move.
 *
 * @param {string} source module source
 * @param {{ production: boolean, importGlobUrl?: string }} options
 * @returns {string} the rewritten source, or `source` when nothing matched
 */
export function rewriteViteMeta(
  source,
  { production, importGlobUrl = IMPORT_GLOB_URL }
) {
  const flags = {
    SSR: 'true',
    DEV: String(!production),
    PROD: String(production),
  };
  let rewritten = source.replace(
    ENV_FLAG,
    (_, key) => flags[/** @type {'SSR' | 'DEV' | 'PROD'} */ (key)]
  );
  if (rewritten.includes('import.meta.glob(')) {
    rewritten =
      `import { importGlob as __importGlob } from ${JSON.stringify(importGlobUrl)};` +
      rewritten.replace(GLOB_CALL, 'await __importGlob(import.meta.url, ');
  }
  return rewritten;
}

const EXTENSION_SOURCE = /^(themes|plugins)\/([^/]+)\/.*\.[cm]?[jt]sx?$/;

/** @type {Map<string, boolean>} package.json path → declares "type": "module" */
const esmPackages = new Map();

/**
 * Themes and plugins are ES modules (Vite treated them as such). Node and
 * node-tsx pick the format from the nearest package.json, so a package
 * without `"type": "module"` fails with a bare syntax error. Fail with the
 * fix instead.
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
 * For first-party ES modules: rejects non-ESM extension packages, rewrites
 * Vite's `import.meta` features in `app/`, and always returns the source as a
 * string (Node's default loader returns bytes for `.js`), which
 * `remix/node-hmr` needs to track the module for dev restarts.
 *
 * @param {string} url
 * @param {{ format?: string }} context
 * @param {(url: string, context?: object) => { format?: string, source?: unknown }} nextLoad
 */
export function load(url, context, nextLoad) {
  const appUrl = pathToFileURL(path.join(appDir, path.sep)).href;
  const inApp = isSourceUrl(url) && url.startsWith(appUrl);
  if (inApp) assertExtensionIsModule(url.slice(appUrl.length));

  const result = nextLoad(url, context);
  if (
    !isSourceUrl(url) ||
    result.format !== 'module' ||
    result.source == null
  ) {
    return result;
  }
  let source =
    typeof result.source === 'string'
      ? result.source
      : utf8.decode(/** @type {Uint8Array} */ (result.source));
  if (
    inApp &&
    (source.includes('import.meta.glob') || source.includes('import.meta.env'))
  ) {
    source = rewriteViteMeta(source, {
      production: process.env.NODE_ENV === 'production',
    });
  }
  return { ...result, source };
}
