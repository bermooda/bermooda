// Runtime stand-in for Vite's `import.meta.glob`, for the shapes `app/` uses.
// `./hooks.mjs` rewrites each `import.meta.glob(pattern, options)` call in
// `app/` into `await importGlob(import.meta.url, pattern, options)`.

import { globSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_APP_DIR = fileURLToPath(new URL('../../app/', import.meta.url));

/**
 * Imports the files matching `pattern`, keyed like Vite keys them:
 * `/app/…` for `#/…` patterns and `./…` (relative to the importer) for
 * relative ones. Without `eager`, values are loader functions.
 *
 * @param {string} parentUrl `import.meta.url` of the calling module
 * @param {string} pattern glob, relative (`./i18n/*.json`) or aliased (`#/themes/*\/index.js`)
 * @param {{ eager?: boolean, import?: string }} [options]
 * @param {string} [appDir] absolute `app/` directory (tests)
 * @returns {Promise<Record<string, unknown>>}
 */
export async function importGlob(
  parentUrl,
  pattern,
  options = {},
  appDir = DEFAULT_APP_DIR
) {
  const parentDir = path.dirname(fileURLToPath(parentUrl));
  const aliased = pattern.startsWith('#/');
  const cwd = aliased ? appDir : parentDir;
  const files = globSync(aliased ? pattern.slice(2) : pattern, { cwd }).sort();

  /** @type {Record<string, unknown>} */
  const modules = {};
  for (const file of files) {
    const absolute = path.join(cwd, file);
    const key = aliased
      ? `/app/${toPosix(path.relative(appDir, absolute))}`
      : `./${toPosix(path.relative(parentDir, absolute))}`;
    const url = pathToFileURL(absolute).href;
    const load = async () => {
      const mod = absolute.endsWith('.json')
        ? await import(url, { with: { type: 'json' } })
        : await import(url);
      return options.import ? mod[options.import] : mod;
    };
    modules[key] = options.eager ? await load() : load;
  }
  return modules;
}

/** @param {string} p */
function toPosix(p) {
  return p.split(path.sep).join('/');
}
