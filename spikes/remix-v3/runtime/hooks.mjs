// Spike A — Node module customization hooks that let today's Vite-flavored
// `app/` source run directly on Node (with `remix/node-tsx` handling JSX).
//
// They paper over the four Vite-only features `app/` relies on:
//   1. `#/…` and `#bermooda.config` aliases (Vite `resolve.alias`)
//   2. extensionless + directory-index specifiers (~2,300 imports)
//   3. JSON imports without `with { type: 'json' }`
//   4. `import.meta.glob` / `import.meta.env`
//
// This is spike code: it exists to measure the gap, not to ship.

import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../..'
);
const APP = path.join(ROOT, 'app');
const EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.mjs'];

/** @param {string} file */
function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Try `file`, `file.{js,jsx,ts,tsx}`, then `file/index.{…}`.
 *
 * @param {string} file absolute path without guaranteed extension
 * @returns {string | null}
 */
function probe(file) {
  if (isFile(file)) return file;
  for (const ext of EXTENSIONS) if (isFile(file + ext)) return file + ext;
  for (const ext of EXTENSIONS) {
    const index = path.join(file, `index${ext}`);
    if (isFile(index)) return index;
  }
  return null;
}

export const stats = { aliased: 0, probed: 0, json: 0, globs: 0 };

export async function resolve(specifier, context, nextResolve) {
  let target = null;

  if (specifier === '#bermooda.config') {
    target = path.join(ROOT, 'bermooda.config.js');
  } else if (specifier.startsWith('#/')) {
    target = probe(path.join(APP, specifier.slice(2)));
    stats.aliased++;
  } else if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    context.parentURL?.startsWith('file:') &&
    !context.parentURL.includes('/node_modules/')
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const absolute = path.resolve(parentDir, specifier);
    if (!isFile(absolute)) {
      target = probe(absolute);
      if (target) stats.probed++;
    }
  }

  const result = target
    ? { url: pathToFileURL(target).href, shortCircuit: true }
    : await nextResolve(specifier, context);

  if (result.url.endsWith('.json') && !context.importAttributes?.type) {
    stats.json++;
    return { ...result, importAttributes: { type: 'json' } };
  }
  return result;
}

const GLOB_RE = /import\.meta\.glob\(/g;
const ENV_RE = /import\.meta\.env\.(SSR|DEV|PROD)\b/g;

export async function load(url, context, nextLoad) {
  const inApp =
    url.startsWith(pathToFileURL(APP).href) && !url.includes('/node_modules/');
  const result = await nextLoad(url, context);
  if (!inApp) return result;
  if (result.format !== 'module' || result.source == null) return result;

  let source = String(result.source);
  if (
    !source.includes('import.meta.glob') &&
    !source.includes('import.meta.env')
  ) {
    return result;
  }
  source = source
    .replace(GLOB_RE, () => {
      stats.globs++;
      return 'await globalThis.__bermoodaGlob(import.meta.url, ';
    })
    .replace(ENV_RE, (_, key) =>
      key === 'SSR'
        ? 'true'
        : key === 'DEV'
          ? String(process.env.NODE_ENV !== 'production')
          : String(process.env.NODE_ENV === 'production')
    );
  return { ...result, source };
}

export { ROOT, APP, existsSync };
