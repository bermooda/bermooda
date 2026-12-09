// app/core/themes/index.test.server.js
// Server-environment tests for the theme loader (runs in Node, not happy-dom).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Setting } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  expectCalledWith,
  expectEqual,
  expectNotCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

// ---------------------------------------------------------------------------
// Mocks — must be declared before any imports that use the mocked modules.
// ---------------------------------------------------------------------------

await mockModule('#/utils/logger.server.js', {
  default: {
    child: fn(() => ({
      info: fn(),
      error: fn(),
      debug: fn(),
      warn: fn(),
    })),
    info: fn(),
    error: fn(),
  },
});

await mockModule('#/utils/cache/index.server.js', {
  getCachedResult: fn(async (_key, callback) => callback()),
  invalidateCacheKey: fn(),
  invalidateCachePrefix: fn(),
});

await mockModule('#/core/settings/index.server.js', {
  get: fn(),
  set: fn(),
});

await mockModule('#/core/plugins/index.server.js', {
  getPluginBlocksForSlot: fn(async () => []),
});

await mockModule('#/core/themes/storefront-components/index.js', {
  registerStorefrontTheme: fn(),
});

const { REQUIRED_COMPONENTS, SLOT_NAMES } =
  await import('#/core/themes/manifest.js');
const { invalidateCacheKey, invalidateCachePrefix } =
  await import('#/utils/cache/index.server.js');
const { default: logger } = await import('#/utils/logger.server.js');
const { getPluginBlocksForSlot } =
  await import('#/core/plugins/index.server.js');
const { get, set } = await import('#/core/settings/index.server.js');
const { registerStorefrontTheme } =
  await import('#/core/themes/storefront-components/index.js');

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are registered.
// ---------------------------------------------------------------------------

const {
  defineTheme,
  registerTheme,
  resolveActiveTheme,
  preloadStorefrontTheme,
  invalidateThemeCache,
  listRegisteredThemes,
  getRegisteredTheme,
  getRegisteredThemeBySlug,
  loadThemeSettings,
  parseThemeSettingValue,
  saveThemeSettings,
  setActiveTheme,
  getSlotBlocks,
  getSlotBlocksMap,
  __discoverThemesFrom,
  listSkippedThemes,
  __resetRegistry,
} = await import('#/core/themes/index.server.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validManifest(overrides = {}) {
  return {
    id: '@bermooda/test-theme',
    title: 'Test Theme',
    version: '1.0.0',
    slug: 'test-theme',
    components: Object.fromEntries(
      REQUIRED_COMPONENTS.map((name) => [name, () => null])
    ),
    ...overrides,
  };
}

function validRuntime(overrides = {}) {
  return {
    components: Object.fromEntries(
      REQUIRED_COMPONENTS.map((name) => [name, () => null])
    ),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// defineTheme — runtime validation
// ---------------------------------------------------------------------------

/**
 * Store the `activeTheme` setting as it is (no JSON encoding).
 *
 * @param {string} value
 */
async function storeActiveThemeSetting(value) {
  await db
    .insert(Setting)
    .values({ key: 'activeTheme', value })
    .onConflictDoUpdate({ target: Setting.key, set: { value } });
}

describe('defineTheme — runtime fields', () => {
  it('returns the runtime when required components are present', () => {
    const runtime = validRuntime();
    expect(defineTheme(runtime)).toBe(runtime);
  });

  it('does not require package identity fields', () => {
    expect(() => defineTheme(validRuntime())).not.toThrow();
  });

  it('throws when runtime is null', () => {
    expect(() => defineTheme(null)).toThrow();
  });

  it('throws when components is missing', () => {
    expect(() => defineTheme({})).toThrow(/components/);
  });
});

describe('defineTheme — required component presence', () => {
  for (const componentName of REQUIRED_COMPONENTS) {
    it(`throws when "${componentName}" is absent from runtime.components`, () => {
      const runtime = validRuntime();
      delete runtime.components[componentName];
      expect(() => defineTheme(runtime)).toThrow(new RegExp(componentName));
    });
  }
});

// ---------------------------------------------------------------------------
// registerTheme + registry helpers
// ---------------------------------------------------------------------------

describe('registerTheme + registry helpers', () => {
  beforeEach(async () => {
    await resetDatabase();
    __resetRegistry();
    clearAllMocks();
  });

  it('registers the theme in server and client registries', () => {
    const manifest = validManifest({
      id: '@bermooda/my-theme',
      slug: 'my-theme',
    });
    registerTheme(manifest);

    expect(listRegisteredThemes()).toEqual([manifest]);
    expect(getRegisteredTheme('@bermooda/my-theme')).toBe(manifest);
    expect(getRegisteredThemeBySlug('my-theme')).toBe(manifest);
    expect(registerStorefrontTheme).toHaveBeenCalledWith(manifest);
  });

  it('requires package identity when registering a theme', () => {
    const { id: _id, ...noId } = validManifest();
    const { title: _title, ...noTitle } = validManifest();
    const { slug: _slug, ...noSlug } = validManifest();

    expect(() => registerTheme(noId)).toThrow(/id/);
    expect(() => registerTheme(noTitle)).toThrow(/title/);
    expect(() => registerTheme(noSlug)).toThrow(/slug/);
  });
});

describe('registerTheme + resolveActiveTheme', () => {
  beforeEach(async () => {
    await resetDatabase();
    __resetRegistry();
    clearAllMocks();
  });

  it('returns the registered theme when DB returns its id', async () => {
    const manifest = validManifest({
      id: '@bermooda/my-theme',
      title: 'My Theme',
      slug: 'my-theme',
    });
    registerTheme(manifest);

    await storeActiveThemeSetting('@bermooda/my-theme');

    const result = await resolveActiveTheme();
    expect(result).toBe(manifest);
  });

  it('returns the registered theme when the stored id is JSON-encoded', async () => {
    const manifest = validManifest({
      id: '@bermooda/my-theme',
      title: 'My Theme',
      slug: 'my-theme',
    });
    registerTheme(manifest);

    await storeActiveThemeSetting(JSON.stringify('@bermooda/my-theme'));

    const result = await resolveActiveTheme();
    expect(result).toBe(manifest);
  });

  it('returns null when DB returns no activeTheme setting', async () => {
    const result = await resolveActiveTheme();
    expect(result).toBeNull();
  });

  it('returns null when the active theme id is not in the registry', async () => {
    await storeActiveThemeSetting('unknown-theme');

    const result = await resolveActiveTheme();
    expect(result).toBeNull();
  });
});

describe('preloadStorefrontTheme', () => {
  beforeEach(async () => {
    await resetDatabase();
    __resetRegistry();
    clearAllMocks();
  });

  it('returns the active theme id and falls back to default', async () => {
    const manifest = validManifest({
      id: '@bermooda/shop-theme',
      slug: 'shop-theme',
    });
    registerTheme(manifest);

    await storeActiveThemeSetting('@bermooda/shop-theme');

    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/shop-theme'
    );
    // Preloaded once: a later change needs invalidateThemeCache().
    await storeActiveThemeSetting('unknown-theme');
    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/shop-theme'
    );
  });

  it('returns default when no active theme is configured', async () => {
    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/theme-default'
    );
  });

  it('invalidates the preload cache', async () => {
    await storeActiveThemeSetting('missing-theme');

    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/theme-default'
    );

    registerTheme(
      validManifest({ id: '@bermooda/next-theme', slug: 'next-theme' })
    );
    await storeActiveThemeSetting('@bermooda/next-theme');
    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/theme-default'
    );

    invalidateThemeCache();
    await expect(preloadStorefrontTheme()).resolves.toBe(
      '@bermooda/next-theme'
    );
  });
});

// ---------------------------------------------------------------------------
// Admin theme settings helpers
// ---------------------------------------------------------------------------

describe('loadThemeSettings', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('returns an empty object when the manifest has no settings', async () => {
    await expect(loadThemeSettings(null)).resolves.toEqual({});
    await expect(loadThemeSettings(validManifest())).resolves.toEqual({});
  });

  it('loads persisted values with defaults', async () => {
    get.mockResolvedValueOnce('dark').mockResolvedValueOnce(null);

    const manifest = validManifest({
      settings: [
        { key: 'accentColor', default: '#000' },
        { key: 'layout', default: 'wide' },
      ],
    });

    await expect(loadThemeSettings(manifest)).resolves.toEqual({
      accentColor: 'dark',
      layout: 'wide',
    });
  });
});

describe('parseThemeSettingValue', () => {
  it('normalizes toggle values', () => {
    expect(parseThemeSettingValue({ type: 'toggle' }, 'on')).toBe(true);
    expect(parseThemeSettingValue({ type: 'toggle' }, null)).toBe(false);
  });

  it('returns raw values for non-toggle settings', () => {
    expect(parseThemeSettingValue({ type: 'text' }, 'hello')).toBe('hello');
    expect(parseThemeSettingValue({ type: 'text' }, null)).toBe('');
  });
});

describe('saveThemeSettings + setActiveTheme', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('persists theme settings from form data', async () => {
    const manifest = validManifest({
      settings: [
        { key: 'accentColor', type: 'text' },
        { key: 'darkMode', type: 'toggle' },
      ],
    });
    const formData = new FormData();
    formData.set('accentColor', '#fff');
    formData.set('darkMode', 'on');

    await saveThemeSettings('test-theme', manifest, formData);

    expect(set).toHaveBeenCalledWith('theme.test-theme.accentColor', '#fff');
    expect(set).toHaveBeenCalledWith('theme.test-theme.darkMode', true);
  });

  it('activates a theme and busts caches', async () => {
    await setActiveTheme('aurora');

    expect(set).toHaveBeenCalledWith('activeTheme', 'aurora');
    expect(invalidateCacheKey).toHaveBeenCalledWith('theme:active');
    expect(invalidateCachePrefix).toHaveBeenCalledWith('i18n:');
  });
});

// ---------------------------------------------------------------------------
// SLOT_NAMES
// ---------------------------------------------------------------------------

describe('SLOT_NAMES', () => {
  it('contains all expected slot names', () => {
    expect(SLOT_NAMES).toHaveLength(10);
    expect(SLOT_NAMES).toContain('layout.header');
  });
});

// ---------------------------------------------------------------------------
// getSlotBlocks
// ---------------------------------------------------------------------------

describe('getSlotBlocks', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('delegates to plugin block resolution', async () => {
    getPluginBlocksForSlot.mockResolvedValueOnce([
      { pluginId: 'hero', component: () => null },
    ]);

    expectEqual(await getSlotBlocks('home.hero'), [
      { pluginId: 'hero', component: match.any(Function) },
    ]);
    expect(getPluginBlocksForSlot).toHaveBeenCalledWith('home.hero');
  });
});

describe('getSlotBlocksMap', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('returns a slot-keyed map for every requested slot', async () => {
    getPluginBlocksForSlot
      .mockResolvedValueOnce([{ pluginId: 'hero', component: () => null }])
      .mockResolvedValueOnce([{ pluginId: 'featured', component: () => null }]);

    const slotBlocks = await getSlotBlocksMap(['home.hero', 'home.featured']);

    expect(getPluginBlocksForSlot).toHaveBeenCalledTimes(2);
    expectEqual(slotBlocks, {
      'home.hero': [{ pluginId: 'hero', component: match.any(Function) }],
      'home.featured': [
        { pluginId: 'featured', component: match.any(Function) },
      ],
    });
  });
});

// ---------------------------------------------------------------------------
// discoverThemes — soft-skip vs hard-fail
// ---------------------------------------------------------------------------

describe('discoverThemes soft-skip behavior', () => {
  /**
   * @param {string} slug
   * @param {Record<string, unknown>} [overrides]
   */
  function discoveryPkg(slug, overrides = {}) {
    return {
      name: `@bermooda/theme-${slug}`,
      version: '1.0.0',
      bermooda: {
        title: `Theme ${slug}`,
        slug,
        engine: '>=0.1.0',
        contract: 2,
      },
      ...overrides,
    };
  }

  function discoveryMod(overrides = {}) {
    return { default: validRuntime(overrides) };
  }

  /**
   * A discovered theme folder (see `listExtensions`).
   *
   * @param {string} folder
   * @param {object | undefined} pkg
   * @param {object} [mod]
   */
  function ext(folder, pkg, mod = discoveryMod()) {
    return {
      kind: 'themes',
      folder,
      dir: `/app/themes/${folder}`,
      pkg,
      load: async () => mod,
    };
  }

  beforeEach(async () => {
    await resetDatabase();
    __resetRegistry();
    clearAllMocks();
  });

  it('registers a valid theme', async () => {
    await __discoverThemesFrom([ext('aurora', discoveryPkg('aurora'))]);

    expect(getRegisteredThemeBySlug('aurora')).toMatchObject({
      id: '@bermooda/theme-aurora',
      slug: 'aurora',
    });
    expectNotCalledWith(
      logger.error,
      match.anything(),
      'Skipping malformed theme'
    );
  });

  it('soft-skips merge/validation failures and logs', async () => {
    await __discoverThemesFrom([
      ext('broken', discoveryPkg('broken'), { default: { components: {} } }),
      ext('good', discoveryPkg('good')),
    ]);

    expect(listRegisteredThemes()).toHaveLength(1);
    expect(getRegisteredThemeBySlug('good')).toBeTruthy();
    expect(getRegisteredThemeBySlug('broken')).toBeNull();
    expectCalledWith(
      logger.error,
      match.objectContaining({ folder: 'broken', err: match.any(Error) }),
      'Skipping malformed theme'
    );
  });

  it('soft-skips folder/slug mismatch and logs', async () => {
    await __discoverThemesFrom([ext('folder-a', discoveryPkg('other-slug'))]);

    expect(listRegisteredThemes()).toEqual([]);
    expectCalledWith(
      logger.error,
      match.objectContaining({ folder: 'folder-a', err: match.any(Error) }),
      'Skipping malformed theme'
    );
  });

  it('soft-skips packages that fail merge and logs', async () => {
    await __discoverThemesFrom([
      ext('nometas', {
        name: '@bermooda/theme-nometas',
        version: '1.0.0',
        // engine and contract pass; title/slug missing → merge fails
        bermooda: { engine: '>=0.1.0', contract: 2 },
      }),
    ]);

    expect(listRegisteredThemes()).toEqual([]);
    expectCalledWith(
      logger.error,
      match.objectContaining({ folder: 'nometas', err: match.any(Error) }),
      'Skipping malformed theme'
    );
  });

  it('throws on duplicate theme slug (outside soft-skip)', async () => {
    // Two entries resolve to the same folder/slug — second must hard-fail.
    await expect(
      __discoverThemesFrom([
        ext('dup', discoveryPkg('dup')),
        ext('dup', discoveryPkg('dup')),
      ])
    ).rejects.toThrow(/Duplicate theme slug "dup"/);

    expect(getRegisteredThemeBySlug('dup')).toBeTruthy();
    expectNotCalledWith(
      logger.error,
      match.anything(),
      'Skipping malformed theme'
    );
  });

  it('soft-skips incompatible engines without importing them', async () => {
    const future = ext(
      'future',
      discoveryPkg('future', {
        bermooda: {
          title: 'Future',
          slug: 'future',
          engine: '>=999.0.0',
          contract: 2,
        },
      })
    );
    future.load = fn(future.load);

    await __discoverThemesFrom([future]);

    expect(future.load).not.toHaveBeenCalled();
    expect(listRegisteredThemes()).toEqual([]);
    expectCalledWith(
      logger.error,
      match.objectContaining({ folder: 'future' }),
      'Skipping incompatible theme'
    );
  });

  it('soft-skips React (contract 1) themes without importing them', async () => {
    const legacy = ext(
      'legacy',
      discoveryPkg('legacy', {
        bermooda: { title: 'Legacy', slug: 'legacy', engine: '>=0.1.0' },
      })
    );
    legacy.load = fn(legacy.load);
    const explicit = ext(
      'explicit',
      discoveryPkg('explicit', {
        bermooda: {
          title: 'Explicit',
          slug: 'explicit',
          engine: '>=0.1.0',
          contract: 1,
        },
      })
    );

    await __discoverThemesFrom([
      legacy,
      explicit,
      ext('good', discoveryPkg('good')),
    ]);

    expect(legacy.load).not.toHaveBeenCalled();
    expect(listRegisteredThemes().map((theme) => theme.slug)).toEqual(['good']);
    expect(
      listSkippedThemes().map((theme) => [theme.folder, theme.reason])
    ).toEqual([
      ['legacy', 'contract'],
      ['explicit', 'contract'],
    ]);
  });

  it('soft-skips an unknown bermooda.contract as malformed', async () => {
    await __discoverThemesFrom([
      ext(
        'odd',
        discoveryPkg('odd', {
          bermooda: {
            title: 'Odd',
            slug: 'odd',
            engine: '>=0.1.0',
            contract: 3,
          },
        })
      ),
    ]);

    expectEqual(listSkippedThemes(), [
      match.objectContaining({
        folder: 'odd',
        reason: 'malformed',
        message: match.stringMatching(/bermooda\.contract/),
      }),
    ]);
  });

  it('lists skipped themes with the reason, in folder order', async () => {
    await __discoverThemesFrom([
      ext(
        'future',
        discoveryPkg('future', {
          bermooda: { title: 'Future', slug: 'future', engine: '>=999.0.0' },
        })
      ),
      ext('good', discoveryPkg('good')),
      ext('mismatch', discoveryPkg('other-slug')),
      ext('nometas', {
        name: '@bermooda/theme-nometas',
        version: '1.0.0',
        bermooda: { engine: '>=0.1.0', contract: 2 },
      }),
      ext(
        'react',
        discoveryPkg('react', {
          bermooda: { title: 'React', slug: 'react', engine: '>=0.1.0' },
        })
      ),
    ]);

    expectEqual(listSkippedThemes(), [
      {
        folder: 'future',
        id: '@bermooda/theme-future',
        title: 'Future',
        version: '1.0.0',
        reason: 'incompatible',
        message: match.stringMatching(/requires bermooda >=999\.0\.0/),
      },
      {
        folder: 'mismatch',
        id: '@bermooda/theme-other-slug',
        title: 'Theme other-slug',
        version: '1.0.0',
        reason: 'malformed',
        message: match.stringMatching(/must match bermooda\.slug/),
      },
      {
        folder: 'nometas',
        id: '@bermooda/theme-nometas',
        title: null,
        version: '1.0.0',
        reason: 'malformed',
        message: match.stringMatching(/bermooda\.title/),
      },
      {
        folder: 'react',
        id: '@bermooda/theme-react',
        title: 'React',
        version: '1.0.0',
        reason: 'contract',
        message: match.stringMatching(/extension contract 1/),
      },
    ]);
  });

  it('forgets the skipped themes of an earlier discovery', async () => {
    await __discoverThemesFrom([ext('mismatch', discoveryPkg('other-slug'))]);
    expect(listSkippedThemes()).toHaveLength(1);

    await __discoverThemesFrom([]);
    expect(listSkippedThemes()).toEqual([]);
  });

  it('throws when package.json is missing for a theme folder', async () => {
    await expect(
      __discoverThemesFrom([ext('orphan', undefined)])
    ).rejects.toThrow(/Missing package.json for theme folder "orphan"/);
  });
});
