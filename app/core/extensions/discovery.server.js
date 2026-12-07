// app/core/extensions/discovery.server.js
// Runtime discovery for the server: finds installed themes and plugins under
// `app/themes/*/` and `app/plugins/*/` with `fs` and loads their modules with
// `import()`, and reads JSON message catalogs from a directory. It replaces
// Vite's `import.meta.glob`, so discovery needs no build step and Node loads
// each extension from source with its own `node_modules`.
//
// The React storefront and plugin dispatchers still find browser modules
// with `import.meta.glob` (`#/core/extensions/glob`) until they move to Remix.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Absolute path of the shop's `app/` directory. */
export const APP_DIR = fileURLToPath(new URL('../../', import.meta.url));

/**
 * The module each kind of extension must have; a folder without it is not
 * an extension.
 */
export const EXTENSION_ENTRIES = Object.freeze({
  themes: 'index.js',
  plugins: 'index.server.js',
});

/**
 * @typedef {keyof typeof EXTENSION_ENTRIES} ExtensionKind
 */

/**
 * @typedef {Object} DiscoveredExtension
 * @property {ExtensionKind} kind
 * @property {string} folder - Folder name under `app/<kind>/`
 * @property {string} dir - Absolute path of the folder
 * @property {Record<string, any> | undefined} pkg - Parsed package.json, or
 *   undefined when the folder has none (callers decide whether that is fatal)
 * @property {(relativePath?: string) => Promise<Record<string, any> | null>} load
 *   Imports the entry module, or another file of the extension by its path
 *   relative to the folder. Resolves to null when that file does not exist.
 */

/**
 * Lists the installed extensions of one kind, sorted by folder name. A
 * folder counts when it has the kind's entry module (`index.js` for themes,
 * `index.server.js` for plugins); hidden folders and files are ignored.
 * Nothing is imported until `load()` is called.
 *
 * @param {ExtensionKind} kind
 * @param {{ appDir?: string }} [options] - `appDir` for tests
 * @returns {DiscoveredExtension[]}
 * @throws {Error} when a package.json is not valid JSON
 */
export function listExtensions(kind, { appDir = APP_DIR } = {}) {
  const entry = EXTENSION_ENTRIES[kind];
  const kindDir = join(appDir, kind);
  if (!existsSync(kindDir)) return [];

  /** @type {DiscoveredExtension[]} */
  const extensions = [];
  for (const folder of readdirSync(kindDir).sort()) {
    if (folder.startsWith('.')) continue;
    const dir = join(kindDir, folder);
    // statSync follows symlinks, so a linked extension folder counts.
    if (!isDirectory(dir) || !existsSync(join(dir, entry))) continue;

    extensions.push({
      kind,
      folder,
      dir,
      pkg: readPackageJson(join(dir, 'package.json')),
      load: (relativePath = entry) => importIfExists(join(dir, relativePath)),
    });
  }
  return extensions;
}

/**
 * Reads every `<name>.json` file in a directory, keyed by `<name>` (for
 * message catalogs, the locale). The result has no prototype, so a lookup by
 * a request-derived name like `__proto__` finds nothing. Returns an empty
 * object when the directory does not exist.
 *
 * @param {string | URL} dir - path or `file:` URL, e.g.
 *   `new URL('./messages/', import.meta.url)`
 * @returns {Record<string, unknown>}
 * @throws {Error} when a file is not valid JSON
 */
export function readJsonCatalogs(dir) {
  const path = dir instanceof URL ? fileURLToPath(dir) : dir;
  /** @type {Record<string, unknown>} */
  const catalogs = Object.create(null);
  if (!existsSync(path)) return catalogs;

  for (const file of readdirSync(path).sort()) {
    if (!file.endsWith('.json')) continue;
    catalogs[basename(file, '.json')] = readJsonFile(join(path, file));
  }
  return catalogs;
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * @param {string} path
 * @returns {Record<string, any> | undefined}
 */
function readPackageJson(path) {
  if (!existsSync(path)) return undefined;
  return /** @type {Record<string, any>} */ (readJsonFile(path));
}

/**
 * @param {string} path
 * @returns {unknown}
 */
function readJsonFile(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(
      `Invalid JSON in ${path}: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err }
    );
  }
}

/**
 * @param {string} path
 * @returns {Promise<Record<string, any> | null>}
 */
async function importIfExists(path) {
  if (!existsSync(path)) return null;
  return import(pathToFileURL(path).href);
}
