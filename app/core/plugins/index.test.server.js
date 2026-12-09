// app/core/plugins/index.test.server.js
// Server-environment tests for the plugin loader (runs in Node, not happy-dom).

import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  expectCalledWith,
  expectEqual,
  expectLastCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const registerPaymentProvider = fn();
const unregisterPaymentProvider = fn();
const registerShippingProvider = fn();
const unregisterShippingProvider = fn();
const registerTaxProvider = fn();
const unregisterTaxProvider = fn();
const registerSearchProvider = fn();
const unregisterSearchProvider = fn();
const setDefaultSearchProvider = fn();
const getDefaultSearchProviderId = fn();
const registerEmailProvider = fn();
const unregisterEmailProvider = fn();
const setActiveEmailProvider = fn();
const getActiveEmailProviderId = fn();

const settingsGet = fn().mockResolvedValue(null);
const settingsSet = fn().mockResolvedValue(undefined);

// Mock prisma — no real database.
const mockPluginData = {
  findUnique: fn(),
  upsert: fn(),
  delete: fn(),
};

const mockSetting = {
  upsert: fn(),
  findUnique: fn(),
};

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
    warn: fn(),
  },
});
await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});
await mockModule('#/core/payments/index.server.js', {
  registerProvider: registerPaymentProvider,
  unregisterProvider: unregisterPaymentProvider,
});
await mockModule('#/libs/email/index.server.js', {
  registerProvider: registerEmailProvider,
  unregisterProvider: unregisterEmailProvider,
  setActiveProvider: setActiveEmailProvider,
  getActiveProviderId: getActiveEmailProviderId,
});
await mockModule('#/libs/prisma.server.js', {
  default: {
    pluginData: mockPluginData,
    setting: mockSetting,
  },
});
await mockModule('#/core/settings/index.server.js', {
  get: settingsGet,
  set: settingsSet,
});
await mockModule('#/core/shipping/index.server.js', {
  registerProvider: registerShippingProvider,
  unregisterProvider: unregisterShippingProvider,
});
await mockModule('#/core/tax/index.server.js', {
  registerProvider: registerTaxProvider,
  unregisterProvider: unregisterTaxProvider,
});
await mockModule('#/core/search/index.server.js', {
  registerProvider: registerSearchProvider,
  unregisterProvider: unregisterSearchProvider,
  setDefaultProvider: setDefaultSearchProvider,
  getDefaultProviderId: getDefaultSearchProviderId,
});
await mockModule('#/core/i18n/index.server.js', {
  loadMessages: fn().mockResolvedValue({}),
});

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are registered.
// ---------------------------------------------------------------------------

const {
  definePlugin,
  defineHooks,
  defineProvider,
  defineProviders,
  register,
  listRegisteredPlugins,
  getRegisteredPluginBySlug,
  getEnabledPluginIds,
  resolvePluginAdminRoute,
  resolvePluginStorefrontRoute,
  sortPluginsByOrder,
  buildFullPluginOrder,
  enable: _enable,
  disable: _disable,
  setPluginEnabledState,
  enablePersistedPlugins,
  pluginProvidesType,
  __resetRegistry,
  _registry,
  _buildCtx,
} = await import('#/core/plugins/index.server.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validPlugin(overrides = {}) {
  return {
    id: '@bermooda/test-plugin',
    title: 'Test Plugin',
    version: '1.0.0',
    slug: 'test-plugin',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// definePlugin — manifest validation
// ---------------------------------------------------------------------------

describe('definePlugin', () => {
  it('returns runtime hooks without requiring identity fields', () => {
    const runtime = { hooks: {} };
    expect(definePlugin(runtime)).toBe(runtime);
  });

  it('returns runtime providers after validation', () => {
    const providers = {
      test_search: defineProvider('search', {
        provider: { search: fn() },
      }),
    };
    const runtime = { providers };
    expect(definePlugin(runtime)).toBe(runtime);
  });

  it('throws when providers are invalid', () => {
    expect(() =>
      definePlugin({ providers: { broken: { type: 'inventory' } } })
    ).toThrow(/inventory/);
  });

  it('throws when manifest is not an object', () => {
    expect(() => definePlugin(null)).toThrow();
    expect(() => definePlugin('string')).toThrow();
    expect(() => definePlugin(42)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// defineHooks — returns hook map unchanged
// ---------------------------------------------------------------------------

describe('defineHooks', () => {
  it('returns the hooks object unchanged', () => {
    const hooks = {
      'order.created': fn(),
      'order.shipped': fn(),
    };
    expect(defineHooks(hooks)).toBe(hooks);
  });

  it('accepts an empty hooks object', () => {
    expect(defineHooks({})).toEqual({});
  });

  it('throws when a hook value is not a function', () => {
    expect(() => defineHooks({ 'order.created': 'not a function' })).toThrow(
      /order.created/
    );
  });

  it('throws when hookMap is not an object', () => {
    expect(() => defineHooks(null)).toThrow();
    expect(() => defineHooks('hooks')).toThrow();
  });
});

// ---------------------------------------------------------------------------
// defineProvider — validates type
// ---------------------------------------------------------------------------

describe('defineProvider', () => {
  it('returns a provider spec with the type attached for "payment"', () => {
    const spec = { name: 'Stripe', charge: fn() };
    const result = defineProvider('payment', spec);
    expect(result.type).toBe('payment');
    expect(result.name).toBe('Stripe');
  });

  it('returns a provider spec with the type attached for "shipping"', () => {
    const result = defineProvider('shipping', { name: 'FedEx' });
    expect(result.type).toBe('shipping');
  });

  it('returns a provider spec with the type attached for "tax"', () => {
    const result = defineProvider('tax', { name: 'TaxJar' });
    expect(result.type).toBe('tax');
  });

  it('returns a provider spec with the type attached for "search"', () => {
    const provider = { search: fn() };
    const result = defineProvider('search', { provider, isDefault: true });
    expect(result.type).toBe('search');
    expect(result.provider).toBe(provider);
    expect(result.isDefault).toBe(true);
  });

  it('returns a provider spec with the type attached for "email"', () => {
    const result = defineProvider('email', {
      name: 'Postmark',
      send: fn(),
    });
    expect(result.type).toBe('email');
    expect(result.name).toBe('Postmark');
    expect(typeof result.send).toBe('function');
  });

  it('throws for an invalid provider type', () => {
    expect(() => defineProvider('inventory', {})).toThrow(/inventory/);
    expect(() => defineProvider('', {})).toThrow();
    expect(() => defineProvider('PAYMENT', {})).toThrow();
  });

  it('throws when spec is not an object', () => {
    expect(() => defineProvider('payment', null)).toThrow();
    expect(() => defineProvider('payment', 'spec')).toThrow();
  });
});

// ---------------------------------------------------------------------------
// defineProviders — validates provider maps
// ---------------------------------------------------------------------------

describe('defineProviders', () => {
  it('returns the provider map unchanged when all entries are valid', () => {
    const providerMap = {
      test_payment: defineProvider('payment', {
        name: 'Test Payment',
        createCheckoutSession: fn(),
      }),
      test_search: defineProvider('search', {
        provider: { search: fn() },
        isDefault: true,
      }),
    };

    expect(defineProviders(providerMap)).toBe(providerMap);
  });

  it('throws when providerMap is not an object', () => {
    expect(() => defineProviders(null)).toThrow();
    expect(() => defineProviders('providers')).toThrow();
  });

  it('throws when a provider entry is missing a valid type', () => {
    expect(() =>
      defineProviders({
        broken: { provider: { search: fn() } },
      })
    ).toThrow(/broken/);

    expect(() =>
      defineProviders({
        broken: { type: 'inventory' },
      })
    ).toThrow(/inventory/);
  });
});

// ---------------------------------------------------------------------------
// Plugin ctx — plugin.get / plugin.set / plugin.delete
// ---------------------------------------------------------------------------

describe('Plugin ctx — plugin.get / plugin.set / plugin.delete', () => {
  const pluginId = 'my-test-plugin';
  let ctx;

  beforeEach(() => {
    ctx = _buildCtx(pluginId);
    clearAllMocks();
  });

  afterEach(() => {
    clearAllMocks();
  });

  describe('plugin.get', () => {
    it('calls prisma.pluginData.findUnique with pluginId + key', async () => {
      mockPluginData.findUnique.mockResolvedValueOnce({
        pluginId,
        key: 'theme',
        value: 'dark',
      });

      const result = await ctx.plugin.get('theme');

      expect(mockPluginData.findUnique).toHaveBeenCalledWith({
        where: { pluginId_key: { pluginId, key: 'theme' } },
      });
      expect(result).toBe('dark');
    });

    it('returns null when the key does not exist', async () => {
      mockPluginData.findUnique.mockResolvedValueOnce(null);

      const result = await ctx.plugin.get('missing-key');

      expect(result).toBeNull();
    });

    it('is namespaced — different pluginId produces different query', async () => {
      const ctx2 = _buildCtx('other-plugin');
      mockPluginData.findUnique.mockResolvedValue(null);

      await ctx.plugin.get('key');
      await ctx2.plugin.get('key');

      expect(mockPluginData.findUnique).toHaveBeenNthCalledWith(1, {
        where: { pluginId_key: { pluginId: 'my-test-plugin', key: 'key' } },
      });
      expect(mockPluginData.findUnique).toHaveBeenNthCalledWith(2, {
        where: { pluginId_key: { pluginId: 'other-plugin', key: 'key' } },
      });
    });
  });

  describe('plugin.set', () => {
    it('calls prisma.pluginData.upsert with pluginId + key + stringified value', async () => {
      mockPluginData.upsert.mockResolvedValueOnce({});

      await ctx.plugin.set('count', 42);

      expect(mockPluginData.upsert).toHaveBeenCalledWith({
        where: { pluginId_key: { pluginId, key: 'count' } },
        create: { pluginId, key: 'count', value: '42' },
        update: { value: '42' },
      });
    });

    it('stringifies object values', async () => {
      mockPluginData.upsert.mockResolvedValueOnce({});
      const obj = { foo: 'bar' };

      await ctx.plugin.set('config', obj);

      expectCalledWith(
        mockPluginData.upsert,
        match.objectContaining({
          create: match.objectContaining({ value: JSON.stringify(obj) }),
        })
      );
    });
  });

  describe('plugin.delete', () => {
    it('calls prisma.pluginData.delete with pluginId + key', async () => {
      mockPluginData.delete.mockResolvedValueOnce({});

      await ctx.plugin.delete('theme');

      expect(mockPluginData.delete).toHaveBeenCalledWith({
        where: { pluginId_key: { pluginId, key: 'theme' } },
      });
    });
  });
});

// ---------------------------------------------------------------------------
// listRegisteredPlugins
// ---------------------------------------------------------------------------

describe('listRegisteredPlugins', () => {
  beforeEach(() => {
    __resetRegistry();
  });

  it('returns an empty array when no plugins are registered', () => {
    expect(listRegisteredPlugins()).toEqual([]);
  });

  it('returns registered plugins after register()', () => {
    register(validPlugin({ id: 'plugin-a', title: 'Plugin A' }));
    const plugins = listRegisteredPlugins();
    expect(plugins).toHaveLength(1);
    expect(plugins[0].id).toBe('plugin-a');
  });
});

// ---------------------------------------------------------------------------
// register — full plugin identity validation
// ---------------------------------------------------------------------------

describe('register', () => {
  beforeEach(() => {
    __resetRegistry();
  });

  it('requires full package identity fields', () => {
    for (const field of ['id', 'title', 'version', 'slug']) {
      expect(() => register({ ...validPlugin(), [field]: undefined })).toThrow(
        new RegExp(field)
      );
    }
  });

  it('requires a lowercase hyphenated slug', () => {
    expect(() => register(validPlugin({ slug: 'Test_Plugin' }))).toThrow(
      /slug/
    );
  });

  it('getRegisteredPluginBySlug returns plugin registered under slug', () => {
    register(validPlugin());
    expect(getRegisteredPluginBySlug('test-plugin')?.id).toBe(
      '@bermooda/test-plugin'
    );
  });
});

describe('getEnabledPluginIds', () => {
  it('returns the persisted enabledPlugins array', async () => {
    settingsGet.mockResolvedValueOnce(['@bermooda/plugin-meilisearch']);
    await expect(getEnabledPluginIds()).resolves.toEqual([
      '@bermooda/plugin-meilisearch',
    ]);
  });

  it('returns an empty array when the setting is missing', async () => {
    settingsGet.mockResolvedValueOnce(null);
    await expect(getEnabledPluginIds()).resolves.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Plugin ordering helpers
// ---------------------------------------------------------------------------

describe('sortPluginsByOrder', () => {
  it('orders plugins by stored pluginOrder with untracked ids last', () => {
    const plugins = [
      { id: 'b', name: 'B', version: '1.0.0' },
      { id: 'a', name: 'A', version: '1.0.0' },
      { id: 'c', name: 'C', version: '1.0.0' },
    ];

    expect(sortPluginsByOrder(plugins, ['c', 'a'])).toEqual([
      { id: 'c', name: 'C', version: '1.0.0' },
      { id: 'a', name: 'A', version: '1.0.0' },
      { id: 'b', name: 'B', version: '1.0.0' },
    ]);
  });
});

describe('buildFullPluginOrder', () => {
  it('appends untracked plugin ids after stored order', () => {
    expect(
      buildFullPluginOrder(['demo-plugin'], ['meilisearch', 'demo-plugin'])
    ).toEqual(['demo-plugin', 'meilisearch']);
  });
});

// ---------------------------------------------------------------------------
// Route resolution
// ---------------------------------------------------------------------------

describe('resolvePluginAdminRoute', () => {
  it('returns null when no bundled plugin ships admin routes', () => {
    expect(resolvePluginAdminRoute('demo-plugin', '')).toBeNull();
    expect(resolvePluginAdminRoute('demo-plugin', 'missing')).toBeNull();
  });
});

describe('resolvePluginStorefrontRoute', () => {
  it('returns null when no storefront route matches', () => {
    expect(resolvePluginStorefrontRoute('demo-plugin', '')).toBeNull();
    expect(resolvePluginStorefrontRoute('demo-plugin', 'missing')).toBeNull();
    expect(resolvePluginStorefrontRoute('missing-plugin', '')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// enable
// ---------------------------------------------------------------------------

describe('enable', () => {
  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
    getDefaultSearchProviderId.mockReturnValue('db');
  });

  it('throws when pluginId is not registered', async () => {
    await expect(_enable('unregistered-plugin')).rejects.toThrow(
      /Plugin "unregistered-plugin" is not registered/
    );
  });

  it('registers hooks and marks the plugin enabled', async () => {
    const handler = fn();
    const manifest = validPlugin({
      id: 'plugin-a',
      title: 'Plugin A',
      hooks: { 'order.created': handler },
    });
    register(manifest);

    await _enable('plugin-a');

    const entry = _registry.get('plugin-a');
    expect(entry.isEnabled).toBe(true);
    expect(entry.handlers.get('order.created')).toBe(handler);
  });

  it('registers before.* hooks with an attribution wrapper', async () => {
    const { deny, emitBefore, _handlers } =
      await import('#/core/events/index.server.js');

    const manifest = validPlugin({
      id: 'plugin-before',
      title: 'Plugin Before',
      hooks: {
        'before.shipment.create': () => {
          deny('Blocked', { code: 'HOLD_CHECK' });
        },
      },
    });
    register(manifest);

    await _enable('plugin-before');

    await expect(
      emitBefore('shipment.create', { orderId: 'order_1' })
    ).rejects.toMatchObject({
      code: 'HOLD_CHECK',
      pluginId: 'plugin-before',
      reason: 'Blocked',
    });

    _handlers.clear();
  });

  it('leaves an explicitly-set pluginId on HookAbortError untouched', async () => {
    const { deny, emitBefore, _handlers } =
      await import('#/core/events/index.server.js');

    const manifest = validPlugin({
      id: 'plugin-before-2',
      title: 'Plugin Before 2',
      hooks: {
        'before.shipment.ship': () => {
          deny('Blocked', { code: 'HOLD_CHECK', pluginId: 'custom-id' });
        },
      },
    });
    register(manifest);

    await _enable('plugin-before-2');

    await expect(
      emitBefore('shipment.ship', { orderId: 'order_1' })
    ).rejects.toMatchObject({
      pluginId: 'custom-id',
    });

    _handlers.clear();
  });

  it('calls onEnable(ctx) when present', async () => {
    const onEnable = fn().mockResolvedValue(undefined);
    const manifest = validPlugin({
      id: 'plugin-b',
      title: 'Plugin B',
      onEnable,
    });
    register(manifest);

    await _enable('plugin-b');

    expect(onEnable).toHaveBeenCalledTimes(1);
    // ctx should have plugin, settings, emit, queue, logger, t properties
    const ctx = onEnable.mock.calls[0].arguments[0];
    expect(ctx).toHaveProperty('plugin');
    expect(ctx).toHaveProperty('settings');
    expect(ctx.settings).toHaveProperty('getPluginSetting');
    expect(ctx.settings).toHaveProperty('setPluginSetting');
    expect(ctx).toHaveProperty('emit');
    expect(ctx).toHaveProperty('logger');
  });

  it('registers payment providers declared in manifest.providers', async () => {
    register(
      validPlugin({
        id: 'plugin-payment',
        title: 'Plugin Payment',
        providers: {
          acme_pay: defineProvider('payment', {
            name: 'Acme Pay',
            createCheckoutSession: fn(),
          }),
        },
      })
    );

    await _enable('plugin-payment');

    expect(registerPaymentProvider).toHaveBeenCalledTimes(1);
    const [providerId, provider] =
      registerPaymentProvider.mock.calls[0].arguments;
    expect(providerId).toBe('acme_pay');
    expectEqual(provider, {
      name: 'Acme Pay',
      createCheckoutSession: match.any(Function),
    });
    expect(provider).not.toHaveProperty('type');
  });

  it('registers search providers with isDefault before calling onEnable', async () => {
    const onEnable = fn().mockResolvedValue(undefined);

    register(
      validPlugin({
        id: 'plugin-search',
        title: 'Plugin Search',
        providers: {
          meilisearch: defineProvider('search', {
            provider: { search: fn() },
            isDefault: true,
          }),
        },
        onEnable,
      })
    );

    await _enable('plugin-search');

    expectCalledWith(
      registerSearchProvider,
      'meilisearch',
      match.objectContaining({ search: match.any(Function) }),
      { isDefault: true }
    );
    expect(registerSearchProvider.mock.invocationCallOrder[0]).toBeLessThan(
      onEnable.mock.invocationCallOrder[0]
    );
  });

  it('registers email providers into the email registry', async () => {
    getActiveEmailProviderId.mockReturnValue(null);

    register(
      validPlugin({
        id: 'plugin-email',
        title: 'Plugin Email',
        providers: {
          postmark: defineProvider('email', {
            name: 'Postmark',
            send: fn(),
          }),
        },
      })
    );

    await _enable('plugin-email');

    expect(registerEmailProvider).toHaveBeenCalledTimes(1);
    const [providerId, provider, options] =
      registerEmailProvider.mock.calls[0].arguments;
    expect(providerId).toBe('postmark');
    expectEqual(provider, {
      name: 'Postmark',
      send: match.any(Function),
    });
    expect(options).toEqual({ isActive: true });
    expect(provider).not.toHaveProperty('type');
  });

  it('is idempotent — second call does nothing when already enabled', async () => {
    const handler = fn();
    const manifest = validPlugin({
      id: 'plugin-c',
      title: 'Plugin C',
      hooks: { 'order.created': handler },
    });
    register(manifest);

    await _enable('plugin-c');
    await _enable('plugin-c');

    const entry = _registry.get('plugin-c');
    expect(entry.isEnabled).toBe(true);
    expect(entry.handlers.size).toBe(1);
  });

  it('unwinds hooks and providers when onEnable throws', async () => {
    const { _handlers } = await import('#/core/events/index.server.js');
    const handler = fn();
    const onEnable = fn().mockRejectedValue(new Error('bootstrap failed'));

    register(
      validPlugin({
        id: 'plugin-fail-enable',
        title: 'Plugin Fail Enable',
        hooks: { 'order.created': handler },
        providers: {
          acme_pay: defineProvider('payment', {
            name: 'Acme Pay',
            createCheckoutSession: fn(),
          }),
        },
        onEnable,
      })
    );

    await expect(_enable('plugin-fail-enable')).rejects.toThrow(
      'bootstrap failed'
    );

    const entry = _registry.get('plugin-fail-enable');
    expect(entry.isEnabled).toBe(false);
    expect(entry.handlers.size).toBe(0);
    expect(unregisterPaymentProvider).toHaveBeenCalledWith('acme_pay');
    expect(_handlers.get('order.created')?.includes(handler) ?? false).toBe(
      false
    );

    // Can retry enable after failure
    onEnable.mockResolvedValueOnce(undefined);
    clearAllMocks();
    await _enable('plugin-fail-enable');
    expect(entry.isEnabled).toBe(true);
    expect(entry.handlers.get('order.created')).toBe(handler);
  });

  it('is idempotent for plugins that only register providers', async () => {
    register(
      validPlugin({
        id: 'plugin-providers-only',
        title: 'Plugin Providers Only',
        providers: {
          meilisearch: defineProvider('search', {
            provider: { search: fn() },
            isDefault: true,
          }),
        },
      })
    );

    await _enable('plugin-providers-only');
    await _enable('plugin-providers-only');

    expect(registerSearchProvider).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// disable
// ---------------------------------------------------------------------------

describe('disable', () => {
  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
    getDefaultSearchProviderId.mockReturnValue('db');
  });

  it('throws when pluginId is not registered', async () => {
    await expect(_disable('unregistered-plugin')).rejects.toThrow(
      /Plugin "unregistered-plugin" is not registered/
    );
  });

  it('marks the plugin disabled and clears handlers', async () => {
    const manifest = validPlugin({ id: 'plugin-d', title: 'Plugin D' });
    register(manifest);

    await _disable('plugin-d');

    expect(_registry.get('plugin-d').isEnabled).toBe(false);
  });

  it('calls off() for each registered handler and clears handlers', async () => {
    const handler = fn();
    const manifest = validPlugin({
      id: 'plugin-e',
      title: 'Plugin E',
      hooks: { 'order.created': handler },
    });
    register(manifest);

    await _enable('plugin-e');
    const wrappedHandler = _registry
      .get('plugin-e')
      .handlers.get('order.created');

    await _disable('plugin-e');

    const { _handlers } = await import('#/core/events/index.server.js');
    expect(_handlers.get('order.created') ?? []).not.toContain(wrappedHandler);
    expect(_registry.get('plugin-e').handlers.size).toBe(0);
  });

  it('deregisters wrapped before.* handlers so emitBefore runs no handler', async () => {
    const { deny, emitBefore, _handlers } =
      await import('#/core/events/index.server.js');

    const manifest = validPlugin({
      id: 'plugin-before-disable',
      title: 'Plugin Before Disable',
      hooks: {
        'before.shipment.create': () => {
          deny('Blocked');
        },
      },
    });
    register(manifest);

    await _enable('plugin-before-disable');
    await _disable('plugin-before-disable');

    await expect(
      emitBefore('shipment.create', { orderId: 'order_1' })
    ).resolves.toEqual({ orderId: 'order_1' });

    _handlers.clear();
  });

  it('calls onDisable(ctx) when present', async () => {
    const onDisable = fn().mockResolvedValue(undefined);
    const manifest = validPlugin({
      id: 'plugin-f',
      title: 'Plugin F',
      onDisable,
    });
    register(manifest);

    await _disable('plugin-f');

    expect(onDisable).toHaveBeenCalledTimes(1);
    const ctx = onDisable.mock.calls[0].arguments[0];
    expect(ctx).toHaveProperty('plugin');
  });

  it('unregisters email providers on disable', async () => {
    register(
      validPlugin({
        id: 'plugin-email-disable',
        title: 'Plugin Email Disable',
        providers: {
          postmark: defineProvider('email', {
            name: 'Postmark',
            send: fn(),
          }),
        },
      })
    );

    await _enable('plugin-email-disable');
    await _disable('plugin-email-disable');

    expect(unregisterEmailProvider).toHaveBeenCalledWith('postmark');
  });

  it('unregisters manifest providers and restores the previous search default', async () => {
    register(
      validPlugin({
        id: 'plugin-search-disable',
        title: 'Plugin Search Disable',
        providers: {
          meilisearch: defineProvider('search', {
            provider: { search: fn() },
            isDefault: true,
          }),
          acme_pay: defineProvider('payment', {
            name: 'Acme Pay',
            createCheckoutSession: fn(),
          }),
        },
      })
    );

    await _enable('plugin-search-disable');
    clearAllMocks();

    await _disable('plugin-search-disable');

    expect(unregisterSearchProvider).toHaveBeenCalledWith('meilisearch');
    expect(unregisterPaymentProvider).toHaveBeenCalledWith('acme_pay');
    expect(setDefaultSearchProvider).toHaveBeenCalledWith('db');
  });

  it('supports meilisearch-style manifests without manual lifecycle wiring', async () => {
    register({
      id: 'meilisearch-style',
      title: 'Meilisearch Style',
      version: '1.0.0',
      slug: 'meilisearch-style',
      providers: {
        meilisearch: defineProvider('search', {
          provider: { search: fn() },
          isDefault: true,
        }),
      },
    });

    await _enable('meilisearch-style');

    expectCalledWith(
      registerSearchProvider,
      'meilisearch',
      match.objectContaining({ search: match.any(Function) }),
      { isDefault: true }
    );

    clearAllMocks();

    await _disable('meilisearch-style');

    expect(unregisterSearchProvider).toHaveBeenCalledWith('meilisearch');
    expect(setDefaultSearchProvider).toHaveBeenCalledWith('db');
  });
});

describe('setPluginEnabledState email exclusivity', () => {
  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
    getActiveEmailProviderId.mockReturnValue(null);
    settingsGet.mockResolvedValue([]);
  });

  it('disables sibling email provider plugins when activating another', async () => {
    register(
      validPlugin({
        id: '@bermooda/plugin-resend',
        title: 'Resend',
        slug: 'resend',
        providers: {
          resend: defineProvider('email', {
            name: 'Resend',
            send: fn(),
          }),
        },
      })
    );
    register(
      validPlugin({
        id: '@bermooda/plugin-sendgrid',
        title: 'SendGrid',
        slug: 'sendgrid',
        providers: {
          sendgrid: defineProvider('email', {
            name: 'SendGrid',
            send: fn(),
          }),
        },
      })
    );

    expect(pluginProvidesType('@bermooda/plugin-resend', 'email')).toBe(true);

    settingsGet.mockResolvedValue(['@bermooda/plugin-resend']);
    await _enable('@bermooda/plugin-resend');
    clearAllMocks();
    settingsGet.mockResolvedValue(['@bermooda/plugin-resend']);

    await setPluginEnabledState('@bermooda/plugin-sendgrid', true);

    expect(unregisterEmailProvider).toHaveBeenCalledWith('resend');
    expectCalledWith(
      registerEmailProvider,
      'sendgrid',
      match.objectContaining({ name: 'SendGrid' }),
      { isActive: true }
    );
    expectCalledWith(
      settingsSet,
      'enabledPlugins',
      match.arrayContaining(['@bermooda/plugin-sendgrid'])
    );
    // Some `enabledPlugins` write leaves Resend out.
    expect(
      settingsSet.mock.calls.some(
        ({ arguments: [key, value] }) =>
          key === 'enabledPlugins' && !value.includes('@bermooda/plugin-resend')
      )
    ).toBe(true);
  });

  it('rolls back settings and leaves plugin disabled when onEnable throws', async () => {
    const onEnable = fn().mockRejectedValue(new Error('bootstrap failed'));
    const handler = fn();

    register(
      validPlugin({
        id: '@bermooda/plugin-flaky',
        title: 'Flaky',
        slug: 'flaky',
        hooks: { 'order.created': handler },
        onEnable,
      })
    );

    settingsGet.mockResolvedValue([]);

    await expect(
      setPluginEnabledState('@bermooda/plugin-flaky', true)
    ).rejects.toThrow('bootstrap failed');

    const entry = _registry.get('@bermooda/plugin-flaky');
    expect(entry.isEnabled).toBe(false);
    expect(entry.handlers.size).toBe(0);
    expect(settingsSet).toHaveBeenCalledWith('enabledPlugins', [
      '@bermooda/plugin-flaky',
    ]);
    expectLastCalledWith(settingsSet, 'enabledPlugins', []);

    onEnable.mockResolvedValueOnce(undefined);
    await setPluginEnabledState('@bermooda/plugin-flaky', true);
    expect(entry.isEnabled).toBe(true);
  });
});

describe('enablePersistedPlugins email exclusivity', () => {
  function emailPlugin(slug, title) {
    return validPlugin({
      id: `@bermooda/plugin-${slug}`,
      title,
      slug,
      providers: {
        [slug]: defineProvider('email', { name: title, send: fn() }),
      },
    });
  }

  beforeEach(() => {
    __resetRegistry();
    clearAllMocks();
    getActiveEmailProviderId.mockReturnValue(null);
    register(emailPlugin('resend', 'Resend'));
    register(emailPlugin('sendgrid', 'SendGrid'));
    register(validPlugin({ id: '@bermooda/plugin-search', slug: 'search' }));
  });

  it('keeps only the last enabled email provider plugin', async () => {
    settingsGet.mockResolvedValue([
      '@bermooda/plugin-resend',
      '@bermooda/plugin-search',
      '@bermooda/plugin-sendgrid',
    ]);

    await enablePersistedPlugins();

    expect(settingsSet).toHaveBeenCalledWith('enabledPlugins', [
      '@bermooda/plugin-search',
      '@bermooda/plugin-sendgrid',
    ]);
    expect(_registry.get('@bermooda/plugin-resend').isEnabled).toBe(false);
    expect(_registry.get('@bermooda/plugin-sendgrid').isEnabled).toBe(true);
    expect(_registry.get('@bermooda/plugin-search').isEnabled).toBe(true);
  });

  it('leaves settings alone when at most one email provider is enabled', async () => {
    settingsGet.mockResolvedValue([
      '@bermooda/plugin-resend',
      '@bermooda/plugin-search',
    ]);

    await enablePersistedPlugins();

    expect(settingsSet).not.toHaveBeenCalled();
    expect(_registry.get('@bermooda/plugin-resend').isEnabled).toBe(true);
  });
});
