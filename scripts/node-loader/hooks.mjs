// Node module customization hooks that let today's Vite-flavored `app/`
// source run directly on Node (with `remix/node-tsx` transforming JSX).
// Registered by `./register.mjs`.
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

import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Suffixes tried, in order, for a specifier without an extension. */
export const EXTENSIONS = ['.js', '.jsx', '.mjs', '.ts', '.tsx'];

const IMPORT_GLOB_URL = new URL('./import-glob.mjs', import.meta.url).href;

/** Absolute path of the shop's `app/` directory; set by {@link initialize}. */
let appDir = fileURLToPath(new URL('../../app/', import.meta.url));

/**
 * Called by `register()` with its `data` option.
 *
 * @param {{ appDir?: string } | undefined} data
 */
export function initialize(data) {
  if (data?.appDir) appDir = path.resolve(data.appDir);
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
 * @param {Function} nextResolve
 */
export async function resolve(specifier, context, nextResolve) {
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
    : await nextResolve(specifier, context);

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

/**
 * @param {string} url
 * @param {{ format?: string }} context
 * @param {Function} nextLoad
 */
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (
    result.format !== 'module' ||
    result.source == null ||
    !isSourceUrl(url) ||
    !url.startsWith(pathToFileURL(path.join(appDir, path.sep)).href)
  ) {
    return result;
  }
  const source = String(result.source);
  if (
    !source.includes('import.meta.glob') &&
    !source.includes('import.meta.env')
  ) {
    return result;
  }
  return {
    ...result,
    source: rewriteViteMeta(source, {
      production: process.env.NODE_ENV === 'production',
    }),
  };
}
