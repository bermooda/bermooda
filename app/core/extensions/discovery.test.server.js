import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// app/core/extensions/discovery.test.server.js
import { afterEach, beforeEach, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { expect } from 'remix/assert';

import {
  APP_DIR,
  listExtensions,
  readJsonCatalogs,
} from '#/core/extensions/discovery.server.js';

import { expectEqual } from '#/test/helpers/expect.js';

/** @type {string} */
let appDir;

/**
 * Writes `files` (path relative to appDir → contents) into the temp app dir.
 *
 * @param {Record<string, string | object>} files
 */
function write(files) {
  for (const [file, contents] of Object.entries(files)) {
    const path = join(appDir, file);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(
      path,
      typeof contents === 'string' ? contents : JSON.stringify(contents)
    );
  }
}

/** @param {string} slug */
const pkg = (slug) => ({ name: `@x/${slug}`, type: 'module' });

beforeEach(() => {
  appDir = mkdtempSync(join(tmpdir(), 'bermooda-discovery-'));
});

afterEach(() => {
  rmSync(appDir, { recursive: true, force: true });
});

describe('APP_DIR', () => {
  it('is the app/ directory', () => {
    expect(pathToFileURL(APP_DIR).href).toBe(
      new URL('../../', import.meta.url).href
    );
  });
});

describe('listExtensions', () => {
  it('returns [] when the kind directory is missing', () => {
    expect(listExtensions('themes', { appDir })).toEqual([]);
  });

  it('lists folders with the entry module, sorted, with their package.json', () => {
    write({
      'themes/zen/index.js': 'export default { components: {} };',
      'themes/zen/package.json': pkg('zen'),
      'themes/aurora/index.js': 'export default { components: {} };',
      'themes/aurora/package.json': pkg('aurora'),
      'themes/no-entry/package.json': pkg('no-entry'),
      'themes/.hidden/index.js': 'export default {};',
      'themes/README.md': '# Themes',
      'themes/orphan/index.js': 'export default {};',
    });

    const themes = listExtensions('themes', { appDir });

    expect(themes.map(({ folder, pkg }) => [folder, pkg?.name])).toEqual([
      ['aurora', '@x/aurora'],
      ['orphan', undefined],
      ['zen', '@x/zen'],
    ]);
    expect(themes[0]).toMatchObject({
      kind: 'themes',
      dir: join(appDir, 'themes', 'aurora'),
    });
  });

  it('uses index.server.js as the plugin entry', () => {
    write({
      'plugins/search/index.server.js': 'export default {};',
      'plugins/search/package.json': pkg('search'),
      'plugins/theme-like/index.js': 'export default {};',
    });

    expect(listExtensions('plugins', { appDir }).map((e) => e.folder)).toEqual([
      'search',
    ]);
  });

  it('follows symlinked extension folders', () => {
    write({
      'linked-src/index.js': 'export default {};',
      'linked-src/package.json': pkg('linked'),
    });
    mkdirSync(join(appDir, 'themes'));
    symlinkSync(join(appDir, 'linked-src'), join(appDir, 'themes', 'linked'));

    expect(listExtensions('themes', { appDir }).map((e) => e.folder)).toEqual([
      'linked',
    ]);
  });

  it('throws with the path when a package.json is not valid JSON', () => {
    write({
      'themes/bad/index.js': 'export default {};',
      'themes/bad/package.json': '{ nope',
    });

    expect(() => listExtensions('themes', { appDir })).toThrow(
      /Invalid JSON in .*themes\/bad\/package\.json/
    );
  });

  it('imports nothing until load() and loads optional files', async () => {
    write({
      'plugins/search/index.server.js':
        'globalThis.__discoveryLoaded = true; export const pluginManifest = { id: "search" };',
      'plugins/search/package.json': pkg('search'),
      'plugins/search/admin/routes/index.server.js':
        'export const routes = [{ path: "" }];',
    });

    const [search] = listExtensions('plugins', { appDir });
    expect(globalThis.__discoveryLoaded).toBeUndefined();

    expect((await search.load()).pluginManifest).toEqual({ id: 'search' });
    expect(globalThis.__discoveryLoaded).toBe(true);
    expect((await search.load('admin/routes/index.server.js')).routes).toEqual([
      { path: '' },
    ]);
    expect(await search.load('storefront/routes/index.server.js')).toBeNull();
    delete globalThis.__discoveryLoaded;
  });
});

describe('readJsonCatalogs', () => {
  it('reads every JSON file keyed by its name', () => {
    write({
      'i18n/en.json': { hello: 'Hello' },
      'i18n/de.json': { hello: 'Hallo' },
      'i18n/notes.txt': 'not a catalog',
    });

    // A null-prototype object: compared without the prototype.
    expectEqual(readJsonCatalogs(join(appDir, 'i18n')), {
      de: { hello: 'Hallo' },
      en: { hello: 'Hello' },
    });
  });

  it('accepts a file URL and returns {} for a missing directory', () => {
    write({ 'i18n/en.json': { a: 1 } });

    expectEqual(readJsonCatalogs(pathToFileURL(join(appDir, 'i18n/'))), {
      en: { a: 1 },
    });
    expectEqual(readJsonCatalogs(join(appDir, 'missing')), {});
  });

  it('finds nothing for prototype keys', () => {
    write({ 'i18n/en.json': { a: 1 } });
    const catalogs = readJsonCatalogs(join(appDir, 'i18n'));

    expect(catalogs.__proto__).toBeUndefined();
    expect(catalogs.constructor).toBeUndefined();
  });

  it('throws with the path on invalid JSON', () => {
    write({ 'i18n/en.json': '{' });

    expect(() => readJsonCatalogs(join(appDir, 'i18n'))).toThrow(
      /Invalid JSON in .*i18n\/en\.json/
    );
  });
});
