import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const components = new Map();
const rendered = fn();

await mockModule('#/core/themes/storefront-components/index.js', {
  getStorefrontComponent: fn((name) => components.get(name)),
});
await mockModule(
  '#/core/plugins/routes/index.js',
  {
    resolvePluginStorefrontRoute: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/plugins/index.server.js',
  {
    getRegisteredPluginBySlug: fn(),
    isPluginEnabled: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/themes/index.server.js',
  {
    preloadStorefrontTheme: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/storefront/layout.server.js',
  {
    loadStorefrontLayout: fn(),
  },
  { actual: true }
);

const { jsx } = await import('remix/component/jsx-runtime');
const { getRegisteredPluginBySlug, isPluginEnabled } =
  await import('#/core/plugins/index.server.js');
const { resolvePluginStorefrontRoute } =
  await import('#/core/plugins/routes/index.js');
const { loadStorefrontLayout } =
  await import('#/core/storefront/layout.server.js');
const { preloadStorefrontTheme } =
  await import('#/core/themes/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const sampleManifest = {
  id: '@acme/demo-plugin',
  title: 'Demo Plugin',
  slug: 'demo-plugin',
};

function MockLayout(handle) {
  return () =>
    jsx('div', {
      'data-testid': 'storefront-shell',
      'children': handle.props.children,
    });
}

function MockPluginPage(handle) {
  return () => {
    rendered({ ...handle.props });
    const { loaderData, actionData } = handle.props;
    return jsx('div', {
      children: `Event count: ${loaderData?.eventCount}; saved: ${actionData?.saved ?? 'no'}`,
    });
  };
}

function post(path) {
  return fetchApp(path, { method: 'POST', body: new FormData() });
}

describe('/apps/:pluginId dispatcher', () => {
  beforeEach(() => {
    clearAllMocks();
    components.clear();
    components.set('Layout', MockLayout);
    preloadStorefrontTheme.mockResolvedValue('default');
    loadStorefrontLayout.mockImplementation(async ({ headers }) => {
      headers.append('Set-Cookie', 'locale=en; Path=/');
      return { locale: 'en', currency: 'USD', messages: {} };
    });
    getRegisteredPluginBySlug.mockReturnValue(sampleManifest);
    isPluginEnabled.mockResolvedValue(true);
  });

  it('reports an unknown plugin', async () => {
    getRegisteredPluginBySlug.mockReturnValue(null);

    const response = await fetchApp('/apps/missing');

    const html = await response.text();
    expect(html).toContain('Plugin not found');
    expect(html).toContain('<span class="font-mono">missing</span>');
    expect(html).toContain('data-testid="storefront-shell"');
    expect(resolvePluginStorefrontRoute).not.toHaveBeenCalled();
  });

  it('reports a disabled plugin', async () => {
    isPluginEnabled.mockResolvedValue(false);

    const response = await fetchApp('/apps/demo-plugin');

    expect(isPluginEnabled).toHaveBeenCalledWith('@acme/demo-plugin');
    const html = await response.text();
    expect(html).toContain('Demo Plugin');
    expect(html).toContain('unavailable until the plugin is enabled');
    expect(resolvePluginStorefrontRoute).not.toHaveBeenCalled();
  });

  it('reports a path with no plugin route', async () => {
    resolvePluginStorefrontRoute.mockImplementation((_slug, path) =>
      path === '' ? { path: '', params: {}, Component: MockPluginPage } : null
    );

    const response = await fetchApp('/apps/demo-plugin/missing');

    expect(resolvePluginStorefrontRoute).toHaveBeenCalledWith(
      'demo-plugin',
      'missing'
    );
    expect(await response.text()).toContain(
      'This plugin has no storefront page for this path.'
    );
    expect(rendered).not.toHaveBeenCalled();
  });

  it('reports a plugin without storefront pages', async () => {
    resolvePluginStorefrontRoute.mockReturnValue(null);

    const response = await fetchApp('/apps/demo-plugin');

    expect(await response.text()).toContain(
      'This plugin has no storefront pages.'
    );
  });

  it('renders the matched route Component with loaderData and params inside the theme Layout', async () => {
    const pluginLoader = fn().mockResolvedValue({ eventCount: 7 });
    resolvePluginStorefrontRoute.mockImplementation((_slug, path) => ({
      path,
      params: path === 'reports/daily' ? { report: 'daily' } : {},
      loader: pluginLoader,
      Component: MockPluginPage,
    }));

    const response = await fetchApp('/apps/demo-plugin/reports/daily');

    expect(response.status).toBe(200);
    expect(getRegisteredPluginBySlug).toHaveBeenCalledWith('demo-plugin');
    expect(resolvePluginStorefrontRoute).toHaveBeenCalledWith(
      'demo-plugin',
      'reports/daily'
    );
    const params = {
      'pluginId': 'demo-plugin',
      '*': 'reports/daily',
      'report': 'daily',
    };
    expectCalledWith(pluginLoader, {
      request: match.any(Request),
      params,
    });
    expect(rendered).toHaveBeenCalledWith({
      loaderData: { eventCount: 7 },
      actionData: undefined,
      params,
    });
    const html = await response.text();
    expect(html).toMatch(
      /data-testid="storefront-shell"><div>Event count: 7; saved: no/
    );
    expect(html).toContain('<title>Demo Plugin — Storefront</title>');
    expect(response.headers.getSetCookie()).toContain('locale=en; Path=/');
  });

  it('passes a Response from the plugin loader through', async () => {
    resolvePluginStorefrontRoute.mockReturnValue({
      path: '',
      params: {},
      loader: () => Response.json({ ok: true }, { status: 201 }),
      Component: MockPluginPage,
    });

    const response = await fetchApp('/apps/demo-plugin');

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('passes a Response from the plugin action through', async () => {
    const pluginAction = fn().mockResolvedValue(
      new Response(null, {
        status: 303,
        headers: { Location: '/apps/demo-plugin/orders' },
      })
    );
    resolvePluginStorefrontRoute.mockReturnValue({
      path: 'orders/:id',
      params: { id: 'abc' },
      action: pluginAction,
      Component: MockPluginPage,
    });

    const response = await post('/apps/demo-plugin/orders/abc');

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/apps/demo-plugin/orders');
    expect(isPluginEnabled).toHaveBeenCalledWith('@acme/demo-plugin');
    expect(resolvePluginStorefrontRoute).toHaveBeenCalledWith(
      'demo-plugin',
      'orders/abc'
    );
    expectCalledWith(pluginAction, {
      request: match.any(Request),
      params: { 'pluginId': 'demo-plugin', '*': 'orders/abc', 'id': 'abc' },
    });
  });

  it('re-renders with action data as actionData', async () => {
    resolvePluginStorefrontRoute.mockReturnValue({
      path: '',
      params: {},
      loader: fn().mockResolvedValue({ eventCount: 3 }),
      action: fn().mockResolvedValue({ saved: true }),
      Component: MockPluginPage,
    });

    const response = await post('/apps/demo-plugin');

    expect(response.status).toBe(200);
    expectCalledWith(
      rendered,
      match.objectContaining({
        loaderData: { eventCount: 3 },
        actionData: { saved: true },
      })
    );
    expect(await response.text()).toContain('Event count: 3; saved: true');
  });

  it('answers POST for an unknown plugin with 404', async () => {
    getRegisteredPluginBySlug.mockReturnValue(null);

    const response = await post('/apps/missing');

    expect(response.status).toBe(404);
  });

  it('answers POST for a disabled plugin with 404', async () => {
    isPluginEnabled.mockResolvedValue(false);

    const response = await post('/apps/demo-plugin');

    expect(response.status).toBe(404);
    expect(resolvePluginStorefrontRoute).not.toHaveBeenCalled();
  });

  it('answers POST with 405 when the matched route has no action', async () => {
    resolvePluginStorefrontRoute.mockReturnValue({
      path: '',
      params: {},
      loader: fn(),
    });

    const response = await post('/apps/demo-plugin');

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('answers POST with 405 when no route matches', async () => {
    resolvePluginStorefrontRoute.mockReturnValue(null);

    const response = await post('/apps/demo-plugin/missing');

    expect(response.status).toBe(405);
  });
});
