// app/core/plugins/registry.test.server.js
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/utils/logger.server', () => ({
  default: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import logger from '#/utils/logger.server';
import {
  __discoverPluginsFrom,
  __resetRegistry,
  getRegisteredPluginBySlug,
  listRegisteredPlugins,
  resolvePluginAdminRoute,
  resolvePluginStorefrontRoute,
} from '#/core/plugins/registry.server';

/**
 * @param {string} slug
 * @param {Record<string, unknown>} [bermooda]
 */
function pkg(slug, bermooda = {}) {
  return {
    name: `@bermooda/plugin-${slug}`,
    version: '1.0.0',
    bermooda: { title: slug, slug, engine: '>=0.0.0', ...bermooda },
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
function ext(folder, pkgJson, mod = {}, files = {}) {
  return {
    kind: 'plugins',
    folder,
    dir: `/app/plugins/${folder}`,
    pkg: pkgJson,
    load: async (/** @type {string | undefined} */ file) =>
      file === undefined ? mod : (files[file] ?? null),
  };
}

describe('__discoverPluginsFrom', () => {
  beforeEach(() => {
    __resetRegistry();
    vi.clearAllMocks();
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
    future.load = vi.fn(future.load);
    await __discoverPluginsFrom([future]);

    expect(future.load).not.toHaveBeenCalled();

    expect(listRegisteredPlugins()).toHaveLength(0);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ folder: 'future' }),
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
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ folder, err: expect.any(Error) }),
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

    expect(resolvePluginAdminRoute('search', '')).toEqual({
      path: '',
      loader,
      params: {},
    });
    expect(resolvePluginStorefrontRoute('search', 'results/shoes')).toEqual({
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
});
