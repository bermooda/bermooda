// The extension admin pages on Remix (Phase 5.4d): themes, plugins and the
// plugin admin dispatcher (/admin/plugins/:pluginId/*).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  settings: /** @type {Record<string, unknown>} */ ({}),
  listRegisteredThemes: fn(),
  listSkippedThemes: fn(),
  resolveActiveTheme: fn(),
  loadThemeSettings: fn(),
  getRegisteredTheme: fn(),
  saveThemeSettings: fn(),
  setActiveTheme: fn(),
  listRegisteredPlugins: fn(),
  setPluginEnabledState: fn(),
  setPluginOrder: fn(),
  getRegisteredPluginBySlug: fn(),
  loadPluginSettings: fn(),
  savePluginSettings: fn(),
  resolvePluginAdminRoute: fn(),
  sendErrorAlert: fn(),
};

await mockModule(
  '#/core/settings/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      get: fn(async (key) =>
        key in mocks.settings ? mocks.settings[key] : original.get(key)
      ),
    };
  })(() => import('#/core/settings/index.server.js'))
);
await mockModule(
  '#/core/plugins/routes/index.js',
  {
    resolvePluginAdminRoute: mocks.resolvePluginAdminRoute,
  },
  { actual: true }
);
await mockModule('#/utils/logger.server.js', {
  default: { error: fn(), warn: fn(), info: fn(), debug: fn() },
});
await mockModule(
  '#/libs/alerting/index.server.js',
  {
    sendErrorAlert: mocks.sendErrorAlert,
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    const { redirect } = await import('remix/response/redirect');
    return {
      ...original,
      adminAuthMiddleware: async (context, next) => {
        const session = await mocks.getSession();
        if (!session?.user) return redirect('/admin/login', 302);
        context.set(original.adminAuthContext, session.user);
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);
await mockModule(
  '#/core/plugins/index.server.js',
  {
    listRegisteredPlugins: mocks.listRegisteredPlugins,
    setPluginEnabledState: mocks.setPluginEnabledState,
    setPluginOrder: mocks.setPluginOrder,
    getRegisteredPluginBySlug: mocks.getRegisteredPluginBySlug,
    loadPluginSettings: mocks.loadPluginSettings,
    savePluginSettings: mocks.savePluginSettings,
    resolvePluginAdminRoute: mocks.resolvePluginAdminRoute,
  },
  { actual: true }
);
await mockModule(
  '#/core/themes/index.server.js',
  {
    listRegisteredThemes: mocks.listRegisteredThemes,
    listSkippedThemes: mocks.listSkippedThemes,
    resolveActiveTheme: mocks.resolveActiveTheme,
    loadThemeSettings: mocks.loadThemeSettings,
    getRegisteredTheme: mocks.getRegisteredTheme,
    saveThemeSettings: mocks.saveThemeSettings,
    setActiveTheme: mocks.setActiveTheme,
  },
  { actual: true }
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);

const { jsx } = await import('remix/component/jsx-runtime');
const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

/**
 * @param {string} path
 * @param {Record<string, string | string[]>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of [value].flat()) body.append(name, item);
  }
  return fetchApp(path, { method: 'POST', body });
}

/** @param {string} path */
async function html(path) {
  const response = await fetchApp(path);
  expect(response.status).toBe(200);
  return response.text();
}

/**
 * The props of the islands named `name` on the page, in order.
 *
 * @param {string} page
 * @param {string} name
 */
function islandProps(page, name) {
  const json = page.match(
    /<script type="application\/json" id="rmx-data">(.*?)<\/script>/s
  )?.[1];
  return Object.values(JSON.parse(json ?? '{"h":{}}').h)
    .filter((island) => island.exportName === name)
    .map((island) => island.props);
}

/** @param {string} page */
function panels(page) {
  return Object.fromEntries(
    [...page.matchAll(/<div[^>]*data-tab-panel="([^"]+)"( hidden)?/g)].map(
      ([, name, hidden]) => [name, Boolean(hidden)]
    )
  );
}

const DEFAULT_THEME = {
  id: '@bermooda/theme-default',
  title: 'Default',
  version: '1.2.0',
  description: 'The default theme',
  settings: [
    { key: 'tagline', label: 'Tagline', type: 'text' },
    {
      key: 'layout',
      label: 'Layout',
      type: 'select',
      options: ['wide', 'narrow'],
    },
    { key: 'banner', label: 'Banner', type: 'toggle' },
  ],
};
const OTHER_THEME = { id: '@acme/theme-dark', title: 'Dark', version: '0.1.0' };

const RESEND = {
  id: '@bermooda/plugin-resend',
  slug: 'resend',
  title: 'Resend',
  version: '1.0.0',
  providers: { email: { type: 'email' } },
  settings: [
    { key: 'apiKey', label: 'API key', type: 'password' },
    { key: 'from', label: 'From', type: 'text' },
  ],
};
const SEARCH = {
  id: '@acme/plugin-search',
  slug: 'search',
  title: 'Search',
  version: '0.3.0',
  description: 'Full-text search',
};

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.settings = {
    activeTheme: DEFAULT_THEME.id,
    enabledPlugins: [SEARCH.id],
    pluginOrder: [SEARCH.id, RESEND.id],
  };
  mocks.listRegisteredThemes.mockReturnValue([DEFAULT_THEME, OTHER_THEME]);
  mocks.listSkippedThemes.mockReturnValue([]);
  mocks.resolveActiveTheme.mockResolvedValue(DEFAULT_THEME);
  mocks.loadThemeSettings.mockResolvedValue({
    tagline: 'Hello',
    layout: 'narrow',
    banner: true,
  });
  mocks.getRegisteredTheme.mockImplementation((id) =>
    [DEFAULT_THEME, OTHER_THEME].find((theme) => theme.id === id)
  );
  mocks.listRegisteredPlugins.mockReturnValue([SEARCH, RESEND]);
  mocks.getRegisteredPluginBySlug.mockImplementation((slug) =>
    [SEARCH, RESEND].find((plugin) => plugin.slug === slug)
  );
  mocks.loadPluginSettings.mockResolvedValue({
    apiKey: '••••••••',
    from: 'shop@example.com',
  });
  mocks.resolvePluginAdminRoute.mockReturnValue(null);
});

describe('/admin/themes', () => {
  it('lists the themes, the active one first-class, with its settings', async () => {
    const page = await html('/admin/themes');
    expect(page).toContain('<title>Themes — Admin</title>');
    expect(page).toContain('border-accent bg-accent/5 p-5');
    // Only the inactive theme can be activated.
    expect(page.match(/name="intent" value="activate"/g)).toHaveLength(1);
    expect(page).toContain(`name="themeId" value="${OTHER_THEME.id}"`);
    expect(page).toMatch(/id="setting-tagline"[^>]*value="Hello"/);
    expect(page).toMatch(/<option value="narrow" selected/);
    expect(page).toMatch(/id="setting-banner"[^>]*checked/);
  });

  it('lists installed themes that discovery skipped', async () => {
    mocks.listSkippedThemes.mockReturnValue([
      {
        folder: 'old-theme',
        title: 'Old',
        reason: 'contract',
        message: 'contract 1',
      },
    ]);
    const page = await html('/admin/themes');
    expect(page).toContain('role="status"');
    expect(page).toContain('contract 1');
  });

  it('warns when the active theme is not installed', async () => {
    mocks.resolveActiveTheme.mockResolvedValue(null);
    mocks.settings.activeTheme = '@acme/gone';
    const page = await html('/admin/themes');
    expect(page).toContain('@acme/gone');
    expect(page).not.toContain('name="intent" value="save-settings"');
  });

  it('activates a theme', async () => {
    const response = await post('/admin/themes', {
      intent: 'activate',
      themeId: OTHER_THEME.id,
    });
    expect(response.status).toBe(200);
    expect(mocks.setActiveTheme).toHaveBeenCalledWith(OTHER_THEME.id);
  });

  it('saves the active theme settings', async () => {
    const response = await post('/admin/themes', {
      intent: 'save-settings',
      themeId: DEFAULT_THEME.id,
      tagline: 'Hi',
    });
    expect(response.status).toBe(200);
    expectCalledWith(
      mocks.saveThemeSettings,
      DEFAULT_THEME.id,
      DEFAULT_THEME,
      match.any(FormData)
    );
    expect(await response.text()).toContain('Settings saved');
  });

  it('answers an unknown theme or intent with its error and a 400', async () => {
    let response = await post('/admin/themes', {
      intent: 'save-settings',
      themeId: '@acme/nope',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Theme not found');

    response = await post('/admin/themes', { intent: 'nope' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Unknown intent: nope');
  });

  it('logs an unexpected failure and shows the generic error', async () => {
    mocks.saveThemeSettings.mockRejectedValueOnce(new Error('db down'));
    const response = await post('/admin/themes', {
      intent: 'save-settings',
      themeId: DEFAULT_THEME.id,
    });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('db down');
  });
});

describe('/admin/plugins', () => {
  it('lists email providers and other plugins, on the plugins tab', async () => {
    const page = await html('/admin/plugins');
    expect(page).toContain('<title>Plugins — Admin</title>');
    expect(panels(page)).toEqual({ 'plugins': false, 'block-order': true });
    expect(islandProps(page, 'PanelTabs')[0].active).toBe('plugins');
    // Resend is an email provider (activate), Search is enabled (disable).
    expect(page).toMatch(
      /name="intent" value="enable"[^]*value="@bermooda\/plugin-resend"/
    );
    expect(page).toMatch(
      /name="intent" value="disable"[^]*value="@acme\/plugin-search"/
    );
    // Settings link for the plugin with settings only.
    expect(page).toContain('href="/admin/plugins/resend"');
    expect(page).not.toContain('href="/admin/plugins/search"');
  });

  it('shows the settings link for a plugin with admin pages', async () => {
    mocks.resolvePluginAdminRoute.mockImplementation((slug) =>
      slug === 'search' ? { path: '', params: {} } : null
    );
    expect(await html('/admin/plugins')).toContain(
      'href="/admin/plugins/search"'
    );
  });

  it('gives the block order island the saved order', async () => {
    const [order] = islandProps(await html('/admin/plugins'), 'PluginOrder');
    expect(order.plugins.map((plugin) => plugin.id)).toEqual([
      SEARCH.id,
      RESEND.id,
    ]);
    expect(order.enabledPlugins).toEqual([SEARCH.id]);
  });

  it('enables and disables a plugin', async () => {
    let response = await post('/admin/plugins', {
      intent: 'enable',
      pluginId: RESEND.id,
    });
    expect(response.status).toBe(200);
    expect(mocks.setPluginEnabledState).toHaveBeenCalledWith(RESEND.id, true);

    response = await post('/admin/plugins', {
      intent: 'disable',
      pluginId: SEARCH.id,
    });
    expect(response.status).toBe(200);
    expect(mocks.setPluginEnabledState).toHaveBeenCalledWith(SEARCH.id, false);
  });

  it('saves the block order and comes back on its tab', async () => {
    const response = await post('/admin/plugins', {
      intent: 'reorder',
      order: JSON.stringify([RESEND.id, SEARCH.id]),
    });
    expect(response.status).toBe(200);
    expect(mocks.setPluginOrder).toHaveBeenCalledWith([RESEND.id, SEARCH.id]);
    const page = await response.text();
    expect(panels(page)).toEqual({ 'plugins': true, 'block-order': false });
    expect(islandProps(page, 'PanelTabs')[0].active).toBe('block-order');
  });

  it('answers a bad order, a missing id or an unknown intent with a 400', async () => {
    for (const fields of [
      { intent: 'reorder', order: '{nope' },
      { intent: 'reorder', order: '"x"' },
      { intent: 'enable' },
      { intent: 'nope' },
    ]) {
      expect((await post('/admin/plugins', fields)).status).toBe(400);
    }
    expect(mocks.setPluginOrder).not.toHaveBeenCalled();
    expect(mocks.setPluginEnabledState).not.toHaveBeenCalled();
  });

  it('logs a failed toggle and comes back with a 400', async () => {
    mocks.setPluginEnabledState.mockRejectedValueOnce(new Error('onEnable'));
    const response = await post('/admin/plugins', {
      intent: 'enable',
      pluginId: RESEND.id,
    });
    expect(response.status).toBe(400);
  });
});

/** A plugin admin page component (`remix/component`). */
function DemoPage(handle) {
  return () =>
    jsx('p', {
      'data-demo': '',
      'children': `items:${handle.props.loaderData?.items} result:${handle.props.actionData?.result ?? '-'} id:${handle.props.params.id ?? '-'} splat:${handle.props.params['*']}`,
    });
}

describe('/admin/plugins/:pluginId/*', () => {
  it('says when the plugin is not registered', async () => {
    const page = await html('/admin/plugins/nope');
    expect(page).toContain('<title>Plugin: nope — Admin</title>');
    expect(page).toContain('Plugin not found');
  });

  it('says when the plugin has no admin pages, or none for the path', async () => {
    let page = await html('/admin/plugins/search');
    expect(page).toContain('This plugin has no admin pages');

    mocks.resolvePluginAdminRoute.mockImplementation((slug, path) =>
      path === '' ? { path: '', params: {}, Component: DemoPage } : null
    );
    page = await html('/admin/plugins/search/missing');
    expect(page).toContain('This plugin has no admin pages for this path.');
  });

  it('renders the settings form of a settings-only plugin on its root path', async () => {
    const page = await html('/admin/plugins/resend');
    expect(page).toContain('<title>Plugin: resend — Admin</title>');
    expect(page).toContain('id="plugin-settings-form"');
    expect(page).toContain(`name="pluginId" value="${RESEND.id}"`);
    // A configured password is never sent back.
    expect(page).toMatch(/id="setting-apiKey"[^>]*type="password"/);
    expect(page).not.toContain('••••••••"');
    expect(page).toMatch(/id="setting-from"[^>]*value="shop@example.com"/);
  });

  it('renders the route component with its loader data and params', async () => {
    const loader = fn(async () => ({ items: 3 }));
    mocks.resolvePluginAdminRoute.mockImplementation((slug, path) =>
      path === 'items/7'
        ? {
            path: 'items/:id',
            params: { id: '7' },
            loader,
            Component: DemoPage,
          }
        : null
    );
    const page = await html('/admin/plugins/search/items/7');
    expect(page).toContain('items:3 result:- id:7 splat:items/7');
    expectCalledWith(loader, {
      request: match.any(Request),
      params: { 'pluginId': 'search', '*': 'items/7', 'id': '7' },
    });
    // Nested paths show no settings form.
    expect(page).not.toContain('id="plugin-settings-form"');
  });

  it('shows the settings form above the component on the root path', async () => {
    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      loader: async () => ({ items: 1 }),
      Component: DemoPage,
    });
    const page = await html('/admin/plugins/resend');
    expect(page.indexOf('id="plugin-settings-form"')).toBeLessThan(
      page.indexOf('data-demo')
    );
  });

  it('leaves out a component that throws', async () => {
    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      Component: () => () => {
        throw new Error('boom');
      },
    });
    const page = await html('/admin/plugins/search');
    expect(page).toContain('<title>Plugin: search — Admin</title>');
    expect(page).not.toContain('boom');
  });

  it('passes a loader Response through', async () => {
    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      loader: async () => Response.redirect('http://localhost/admin', 302),
      Component: DemoPage,
    });
    expect((await fetchApp('/admin/plugins/search')).status).toBe(302);
  });

  it('saves settings with intent=save-settings', async () => {
    const response = await post('/admin/plugins/resend', {
      intent: 'save-settings',
      pluginId: RESEND.id,
      from: 'hi@example.com',
    });
    expect(response.status).toBe(200);
    expectCalledWith(
      mocks.savePluginSettings,
      RESEND.id,
      RESEND,
      match.any(FormData)
    );
    expect(await response.text()).toContain('Settings saved');
  });

  it('refuses settings for another plugin, or a plugin without settings', async () => {
    let response = await post('/admin/plugins/resend', {
      intent: 'save-settings',
      pluginId: SEARCH.id,
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Missing pluginId');

    response = await post('/admin/plugins/search', {
      intent: 'save-settings',
      pluginId: SEARCH.id,
    });
    expect(response.status).toBe(400);
    expect(mocks.savePluginSettings).not.toHaveBeenCalled();
  });

  it('runs the route action and renders its result as actionData', async () => {
    const action = fn(async ({ request }) => ({
      result: (await request.formData()).get('name'),
    }));
    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      loader: async () => ({ items: 2 }),
      action,
      Component: DemoPage,
    });
    const response = await post('/admin/plugins/search', { name: 'ok' });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('items:2 result:ok');
  });

  it('passes an action Response through', async () => {
    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      action: async () =>
        Response.redirect('http://localhost/admin/plugins/search', 303),
      Component: DemoPage,
    });
    expect((await post('/admin/plugins/search', { a: '1' })).status).toBe(303);
  });

  it('answers 404 for an unknown plugin and 405 without an action', async () => {
    expect((await post('/admin/plugins/nope', { a: '1' })).status).toBe(404);

    mocks.resolvePluginAdminRoute.mockReturnValue({
      path: '',
      params: {},
      Component: DemoPage,
    });
    const response = await post('/admin/plugins/search', { a: '1' });
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });
});
