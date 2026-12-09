import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// app/core/plugins/registry.test.server.js
import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match, expectEqual } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn(), warn: fn() },
});

const { default: logger } = await import('#/utils/logger.server.js');
const {
  __discoverPluginsFrom,
  __resetRegistry,
  getRegisteredPluginBySlug,
  listRegisteredPlugins,
  resolvePluginAdminRoute,
  resolvePluginStorefrontRoute,
} = await import('#/core/plugins/registry.server.js');

/**
 * @param {string} slug
 * @param {Record<string, unknown>} [bermooda]
 */
function pkg(slug, bermooda = {}) {
  return {
    name: `@bermooda/plugin-${slug}`,
    version: '1.0.0',
    bermooda: {
      title: slug,
      slug,
      engine: '>=0.0.0',
      contract: 2,
      ...bermooda,
    },
  };
}

/**
 * A discovered plugin folder (see `listExtensions`).
 *
 * @param {string} folder
 * @param {object | undefined} pkgJson
 * @param {object} [mod] - the `index.server.js` module
 * @param {Record<string, object>} [files] - other modules by relative path
 */
function ext(
  folder,
  pkgJson,
  mod = {},
  files = {},
  dir = `/app/plugins/${folder}`
) {
  return {
    kind: 'plugins',
    folder,
    dir,
    pkg: pkgJson,
    load: async (/** @type {string | undefined} */ file) =>
      file === undefined ? mod : (files[file] ?? null),
  };
}

describe('__discoverPluginsFrom', () => {
  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
  });

  it('registers plugins and prefers the pluginManifest export', async () => {
    await __discoverPluginsFrom([
      ext('search', pkg('search'), { pluginManifest: { hooks: {} } }),
    ]);

    expect(getRegisteredPluginBySlug('search')).toMatchObject({
      id: '@bermooda/plugin-search',
      slug: 'search',
    });
  });

  it('soft-skips incompatible engines without importing them', async () => {
    const future = ext('future', pkg('future', { engine: '>=999.0.0' }));
    future.load = fn(future.load);
    await __discoverPluginsFrom([future]);

    expect(future.load).not.toHaveBeenCalled();

    expect(listRegisteredPlugins()).toHaveLength(0);
    expectCalledWith(
      logger.error,
      match.objectContaining({ folder: 'future' }),
      'Skipping incompatible plugin'
    );
  });

  it('soft-skips malformed packages and slug/folder mismatches', async () => {
    const adminRoutes = {
      'admin/routes/index.server.js': { routes: [{ path: '' }] },
    };
    await __discoverPluginsFrom([
      ext('no-title', pkg('no-title', { title: '' }), {}, adminRoutes),
      ext('renamed', pkg('other-slug'), {}, adminRoutes),
      ext('good', pkg('good')),
    ]);

    // Route modules of skipped plugins are not loaded.
    expect(resolvePluginAdminRoute('no-title', '')).toBeNull();
    expect(resolvePluginAdminRoute('renamed', '')).toBeNull();

    expect(listRegisteredPlugins().map((p) => p.slug)).toEqual(['good']);
    for (const folder of ['no-title', 'renamed']) {
      expectCalledWith(
        logger.error,
        match.objectContaining({ folder, err: match.any(Error) }),
        'Skipping malformed plugin'
      );
    }
  });

  it('throws when a plugin folder has no package.json', async () => {
    await expect(
      __discoverPluginsFrom([ext('orphan', undefined)])
    ).rejects.toThrow(/Missing package.json for plugin folder "orphan"/);
  });

  it('throws on duplicate plugin slugs', async () => {
    await expect(
      __discoverPluginsFrom([ext('dup', pkg('dup')), ext('dup', pkg('dup'))])
    ).rejects.toThrow(/Duplicate plugin slug "dup"/);
  });

  it('indexes the server route modules of a plugin', async () => {
    const loader = async () => ({ ok: true });
    await __discoverPluginsFrom([
      ext(
        'search',
        pkg('search'),
        {},
        {
          'admin/routes/index.server.js': { routes: [{ path: '', loader }] },
          'storefront/routes/index.server.js': {
            default: [{ path: 'results/:q' }],
          },
        }
      ),
    ]);

    expectEqual(resolvePluginAdminRoute('search', ''), {
      path: '',
      loader,
      params: {},
    });
    expectEqual(resolvePluginStorefrontRoute('search', 'results/shoes'), {
      path: 'results/:q',
      params: { q: 'shoes' },
    });
    expect(resolvePluginAdminRoute('other', '')).toBeNull();
  });

  it('adds the Components of routes.client.js to the server routes', async () => {
    const Page = () => null;
    await __discoverPluginsFrom([
      ext(
        'search',
        pkg('search'),
        {},
        {
          'admin/routes/index.server.js': { routes: [{ path: '' }] },
          'admin/routes.client.js': { routes: [{ path: '', Component: Page }] },
          'storefront/routes.client.js': {
            routes: [{ path: '', Component: Page }],
          },
        }
      ),
    ]);

    expect(resolvePluginAdminRoute('search', '')).toEqual({
      path: '',
      Component: Page,
      params: {},
    });
    // Client routes alone register nothing (no loader side to serve them).
    expect(resolvePluginStorefrontRoute('search', '')).toBeNull();
  });

  describe('extension contract', () => {
    /** @type {string[]} */
    const tempDirs = [];

    afterEach(() => {
      for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    /**
     * A plugin folder on disk with the given (empty) subfolders.
     *
     * @param {string[]} folders
     */
    function pluginDir(folders) {
      const dir = mkdtempSync(join(tmpdir(), 'bermooda-plugin-'));
      tempDirs.push(dir);
      for (const folder of folders) {
        mkdirSync(join(dir, folder), { recursive: true });
      }
      return dir;
    }

    it('skips React (contract 1) plugins with UI files without importing them', async () => {
      const withBlocks = ext(
        'blocks',
        pkg('blocks', { contract: undefined }),
        {},
        {},
        pluginDir(['blocks'])
      );
      const withRoutes = ext(
        'routes',
        pkg('routes', { contract: 1 }),
        {},
        {},
        pluginDir(['storefront/routes.client.js'])
      );
      withBlocks.load = fn(withBlocks.load);
      withRoutes.load = fn(withRoutes.load);

      await __discoverPluginsFrom([withBlocks, withRoutes]);

      expect(withBlocks.load).not.toHaveBeenCalled();
      expect(withRoutes.load).not.toHaveBeenCalled();
      expect(listRegisteredPlugins()).toEqual([]);
      for (const folder of ['blocks', 'routes']) {
        expectCalledWith(
          logger.error,
          match.objectContaining({
            folder,
            reason: match.stringMatching(/extension contract 1/),
          }),
          'Skipping incompatible plugin'
        );
      }
    });

    it('skips React plugins that declare blocks in the manifest', async () => {
      await __discoverPluginsFrom([
        ext('hero', pkg('hero', { contract: undefined }), {
          default: { blocks: { 'home.hero': () => null } },
        }),
      ]);

      expect(listRegisteredPlugins()).toEqual([]);
      expectCalledWith(
        logger.error,
        match.objectContaining({ folder: 'hero' }),
        'Skipping incompatible plugin'
      );
    });

    it('runs server-only plugins under any contract', async () => {
      await __discoverPluginsFrom([
        ext('mailer', pkg('mailer', { contract: undefined }), {
          default: { hooks: {} },
        }),
        ext(
          'ui',
          pkg('ui'),
          { default: { blocks: { 'home.hero': () => null } } },
          {},
          pluginDir(['blocks'])
        ),
      ]);

      expect(listRegisteredPlugins().map((p) => p.slug)).toEqual([
        'mailer',
        'ui',
      ]);
    });

    it('skips an unknown bermooda.contract as malformed', async () => {
      await __discoverPluginsFrom([ext('odd', pkg('odd', { contract: 3 }))]);

      expect(listRegisteredPlugins()).toEqual([]);
      expectCalledWith(
        logger.error,
        match.objectContaining({ folder: 'odd', err: match.any(Error) }),
        'Skipping malformed plugin'
      );
    });
  });
});
