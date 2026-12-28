// The settings admin pages on Remix (Phase 5.4c): settings (+ staff
// invite), API settings (+ new key, new webhook) and loyalty.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  expectCalledWith,
  expectLastCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  getAdminSettingsSnapshot: fn(),
  saveGeneralSettings: fn(),
  saveSeoSettings: fn(),
  saveCurrencySettings: fn(),
  saveLocaleSettings: fn(),
  saveTaxSettings: fn(),
  saveShippingSettings: fn(),
  saveAddressValidationSettings: fn(),
  set: fn(),
  listAdminUsers: fn(),
  requirePermission: fn(),
  updateAdminUserRole: fn(),
  createAdminStaffUser: fn(),
  uploadMedia: fn(),
  deleteStoredObjects: fn(),
  listApiKeys: fn(),
  revokeApiKey: fn(),
  createApiKey: fn(),
  recordAdminAudit: fn(),
  listSubscriptions: fn(),
  deleteSubscription: fn(),
  updateSubscription: fn(),
  createSubscription: fn(),
  getLoyaltyConfig: fn(),
  updateLoyaltySettings: fn(),
  sendErrorAlert: fn(),
};

await mockModule(
  '#/core/settings/index.server.js',
  {
    getAdminSettingsSnapshot: mocks.getAdminSettingsSnapshot,
    saveGeneralSettings: mocks.saveGeneralSettings,
    saveSeoSettings: mocks.saveSeoSettings,
    saveCurrencySettings: mocks.saveCurrencySettings,
    saveLocaleSettings: mocks.saveLocaleSettings,
    saveTaxSettings: mocks.saveTaxSettings,
    saveShippingSettings: mocks.saveShippingSettings,
    saveAddressValidationSettings: mocks.saveAddressValidationSettings,
    set: mocks.set,
  },
  { actual: true }
);
await mockModule('#/utils/logger.server.js', {
  default: { error: fn(), warn: fn(), info: fn(), debug: fn() },
});
await mockModule(
  '#/core/storage/index.server.js',
  {
    uploadMedia: mocks.uploadMedia,
    deleteStoredObjects: mocks.deleteStoredObjects,
  },
  { actual: true }
);
await mockModule(
  '#/core/api-keys/index.server.js',
  {
    listApiKeys: mocks.listApiKeys,
    revokeApiKey: mocks.revokeApiKey,
    createApiKey: mocks.createApiKey,
  },
  { actual: true }
);
await mockModule(
  '#/core/audit/index.server.js',
  {
    recordAdminAudit: mocks.recordAdminAudit,
  },
  { actual: true }
);
await mockModule(
  '#/core/loyalty/index.server.js',
  {
    getLoyaltyConfig: mocks.getLoyaltyConfig,
    updateLoyaltySettings: mocks.updateLoyaltySettings,
  },
  { actual: true }
);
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
await mockModule(
  '#/core/rbac/index.server.js',
  {
    listAdminUsers: mocks.listAdminUsers,
    requirePermission: mocks.requirePermission,
    updateAdminUserRole: mocks.updateAdminUserRole,
    createAdminStaffUser: mocks.createAdminStaffUser,
  },
  { actual: true }
);
await mockModule(
  '#/core/webhooks/index.server.js',
  {
    listSubscriptions: mocks.listSubscriptions,
    deleteSubscription: mocks.deleteSubscription,
    updateSubscription: mocks.updateSubscription,
    createSubscription: mocks.createSubscription,
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' };

/**
 * @param {string} path
 * @param {Record<string, string | string[] | Blob>} fields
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

/**
 * The `hidden` state of each `data-tab-panel` section.
 *
 * @param {string} page
 */
function panels(page) {
  return Object.fromEntries(
    [...page.matchAll(/<div data-tab-panel="([^"]+)"( hidden)?/g)].map(
      ([, name, hidden]) => [name, Boolean(hidden)]
    )
  );
}

const SETTINGS = {
  shopName: 'Bermooda',
  contactEmail: 'shop@example.com',
  defaultCurrency: 'USD',
  defaultLocale: 'en',
  currencies: ['USD', 'EUR'],
  locales: ['en', 'de'],
  taxMode: 'exclusive',
  taxRegions: [{ country: 'DE', percent: 19 }],
  shippingZones: [
    { id: 'eu', name: 'Europe', countries: ['DE', 'FR'], rateCents: 500 },
  ],
  addressValidationProvider: 'noop',
  seoMetaTitle: '',
  seoMetaDescription: '',
  seoTitleTemplate: '',
  seoAllowIndexing: true,
  seoGoogleSiteVerification: '',
  seoBingSiteVerification: '',
  seoTwitterHandle: '',
  seoOgImageUrl: '',
};

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.getAdminSettingsSnapshot.mockResolvedValue(SETTINGS);
  mocks.listAdminUsers.mockResolvedValue([
    {
      id: 'u1',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      role: 'admin',
      emailVerified: true,
      createdAt: new Date('2026-01-02T00:00:00Z'),
    },
    {
      id: 'u2',
      name: '',
      email: 'bob@example.com',
      role: 'staff',
      emailVerified: false,
      createdAt: new Date('2026-02-03T00:00:00Z'),
    },
  ]);
  mocks.listApiKeys.mockResolvedValue({
    apiKeys: [
      {
        id: 'key12345678',
        label: 'ERP sync',
        scopes: ['admin'],
        lastUsedAt: null,
        createdAt: new Date('2026-03-04T00:00:00Z'),
      },
    ],
  });
  mocks.listSubscriptions.mockResolvedValue({
    subscriptions: [
      {
        id: 'sub12345678',
        url: 'https://hooks.example.com/in',
        label: 'Warehouse',
        events: ['order.created'],
        active: true,
        createdAt: new Date('2026-03-05T00:00:00Z'),
      },
    ],
  });
  mocks.getLoyaltyConfig.mockResolvedValue({
    enabled: true,
    pointsPerDollar: 1,
    redemptionRateCents: 1,
    referralBonusPoints: 100,
  });
});

describe('/admin/settings', () => {
  it('renders every section and shows the general one', async () => {
    const page = await html('/admin/settings');
    expect(panels(page)).toEqual({
      'general': false,
      'seo': true,
      'currencies': true,
      'locales': true,
      'tax': true,
      'shipping': true,
      'address-validation': true,
      'admin-users': true,
      'email-templates': true,
    });
    const [tabs] = islandProps(page, 'PanelTabs');
    expect(tabs.active).toBe('general');
    expect(tabs.tabs.map((tab) => tab.label)).toContain('General');
    expect(page).toContain('value="Bermooda"');
    // The admin locale switcher posts to the locale endpoint and comes back.
    expect(page).toContain('action="/api/set-locale"');
    expect(page).toContain('name="returnTo" value="/admin/settings"');
    expect(islandProps(page, 'AutoSubmitSelect')[0]).toMatchObject({
      name: 'locale',
      value: 'en',
    });
  });

  it('passes the section data to the islands', async () => {
    const page = await html('/admin/settings');
    const [currencies, locales] = islandProps(page, 'EnabledDefaultTable');
    expect(currencies).toMatchObject({
      name: 'currencies',
      defaultName: 'defaultCurrency',
      enabled: ['USD', 'EUR'],
      defaultValue: 'USD',
    });
    expect(currencies.options).toContain('JPY');
    expect(locales).toMatchObject({ name: 'locales', enabled: ['en', 'de'] });
    expect(islandProps(page, 'TaxFields')[0]).toMatchObject({
      taxMode: 'exclusive',
      regions: [{ country: 'DE', percent: 19 }],
    });
    expect(islandProps(page, 'ShippingZones')[0].zones[0].name).toBe('Europe');
    expect(islandProps(page, 'SeoImageUploader')[0].imageUrl).toBe('');
    // The image uploads through a hidden multipart form.
    expect(page).toMatch(
      /<form id="seo-image-upload-form"[^>]*enctype="multipart\/form-data"/
    );
  });

  it('lists the admin users with their role action', async () => {
    const page = await html('/admin/settings');
    expect(page).toContain('bob@example.com');
    expect(page).toContain('name="role" value="admin"');
    expect(page).toContain('href="/admin/settings/users/new"');
  });

  it('saves a section and comes back on it, marked saved', async () => {
    const response = await post('/admin/settings', {
      intent: 'save-tax',
      taxMode: 'inclusive',
      taxRegions: '[]',
    });
    expect(response.status).toBe(200);
    expect(mocks.saveTaxSettings).toHaveBeenCalledWith({
      taxMode: 'inclusive',
      taxRegions: '[]',
    });
    const page = await response.text();
    expect(islandProps(page, 'PanelTabs')[0].active).toBe('tax');
    expect(panels(page).tax).toBe(false);
    expect(panels(page).general).toBe(true);
    const buttons = islandProps(page, 'SaveButton');
    expect(buttons.filter((button) => button.saved)).toHaveLength(1);
  });

  it('posts the general settings', async () => {
    await post('/admin/settings', {
      intent: 'save-general',
      shopName: 'New name',
      contactEmail: 'new@example.com',
    });
    expect(mocks.saveGeneralSettings).toHaveBeenCalledWith({
      shopName: 'New name',
      contactEmail: 'new@example.com',
    });
  });

  it('posts the enabled currencies and the default', async () => {
    await post('/admin/settings', {
      intent: 'save-currencies',
      currencies: ['USD', 'GBP'],
      defaultCurrency: 'GBP',
    });
    expect(mocks.saveCurrencySettings).toHaveBeenCalledWith({
      currencies: ['USD', 'GBP'],
      defaultCurrency: 'GBP',
    });
  });

  it('shows a known error on its section with a 400', async () => {
    mocks.saveShippingSettings.mockRejectedValueOnce(
      Object.assign(new Error('Zone name is required'), {
        code: 'ZONE_INVALID',
      })
    );
    const response = await post('/admin/settings', {
      intent: 'save-shipping',
      shippingZones: '[{}]',
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(islandProps(page, 'PanelTabs')[0].active).toBe('shipping');
    const errors = islandProps(page, 'SaveButton').filter((b) => b.error);
    expect(errors.map((button) => button.error)).toEqual([
      'Zone name is required',
    ]);
    expect(mocks.sendErrorAlert).not.toHaveBeenCalled();
  });

  it('logs an unexpected error and shows a message', async () => {
    mocks.saveSeoSettings.mockRejectedValueOnce(new Error('db down'));
    const response = await post('/admin/settings', { intent: 'save-seo' });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(islandProps(page, 'PanelTabs')[0].active).toBe('seo');
    expect(islandProps(page, 'SaveButton').filter((b) => b.error)).toHaveLength(
      1
    );
  });

  it('uploads and removes the SEO image', async () => {
    mocks.uploadMedia.mockResolvedValue({ url: '/media/og.png' });
    const file = new File(['png'], 'og.png', { type: 'image/png' });
    const upload = await post('/admin/settings', {
      intent: 'upload-seo-image',
      file,
    });
    expect(upload.status).toBe(200);
    expect(mocks.uploadMedia).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenCalledWith('seo.ogImageUrl', '/media/og.png');
    expect(islandProps(await upload.text(), 'PanelTabs')[0].active).toBe('seo');

    const remove = await post('/admin/settings', {
      intent: 'remove-seo-image',
    });
    expect(remove.status).toBe(200);
    expectLastCalledWith(mocks.set, 'seo.ogImageUrl', '');
  });

  it('says why an SEO image was refused, next to the image', async () => {
    const upload = () =>
      post('/admin/settings', {
        intent: 'upload-seo-image',
        file: new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
      });
    const shownError = async (response) => {
      expect(response.status).toBe(400);
      return islandProps(await response.text(), 'SeoImageUploader')[0].error;
    };

    mocks.uploadMedia.mockRejectedValueOnce(
      Object.assign(new Error('internal'), { code: 'UNSUPPORTED_FILE_TYPE' })
    );
    expect(await shownError(await upload())).toMatch(
      /^This file type is not supported/
    );
    expect(mocks.sendErrorAlert).not.toHaveBeenCalled();

    // A fault of the shop, not of the file, is logged and alerted.
    mocks.uploadMedia.mockRejectedValueOnce(
      Object.assign(new Error('Storage PUT failed: 403 Forbidden'), {
        code: 'STORAGE_FAILED',
      })
    );
    expect(await shownError(await upload())).toBe(
      'The file could not be stored. Please try again.'
    );
    expect(mocks.sendErrorAlert).toHaveBeenCalledTimes(1);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('removes an SEO image whose setting could not be saved', async () => {
    const image = { url: '/media/og.png', storageKey: 'media/og.png' };
    mocks.uploadMedia.mockResolvedValue(image);
    mocks.set.mockRejectedValueOnce(new Error('db down'));
    const response = await post('/admin/settings', {
      intent: 'upload-seo-image',
      file: new File(['png'], 'og.png', { type: 'image/png' }),
    });
    expect(response.status).toBe(400);
    expect(mocks.deleteStoredObjects).toHaveBeenCalledWith(image);
  });

  it('rejects an upload without a file', async () => {
    const response = await post('/admin/settings', {
      intent: 'upload-seo-image',
    });
    expect(response.status).toBe(400);
    expect(mocks.uploadMedia).not.toHaveBeenCalled();
  });

  it('changes a role with the settings permission', async () => {
    const response = await post('/admin/settings', {
      intent: 'change-role',
      userId: 'u2',
      role: 'admin',
    });
    expect(response.status).toBe(200);
    expectCalledWith(mocks.requirePermission, ADMIN, match.any(String));
    expect(mocks.updateAdminUserRole).toHaveBeenCalledWith('u2', 'admin');
    expect(islandProps(await response.text(), 'PanelTabs')[0].active).toBe(
      'admin-users'
    );
  });

  it('refuses a role change without the permission', async () => {
    mocks.requirePermission.mockRejectedValueOnce(
      Object.assign(new Error('nope'), { code: 'FORBIDDEN' })
    );
    const response = await post('/admin/settings', {
      intent: 'change-role',
      userId: 'u2',
      role: 'admin',
    });
    expect(response.status).toBe(400);
    expect(mocks.updateAdminUserRole).not.toHaveBeenCalled();
  });

  it('answers an unknown intent with a 400', async () => {
    const response = await post('/admin/settings', { intent: 'nope' });
    expect(response.status).toBe(400);
  });

  it('sends a signed-out visitor to the sign-in page', async () => {
    mocks.getSession.mockResolvedValue(null);
    const response = await fetchApp('/admin/settings');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/login');
  });
});

describe('/admin/settings/users/new', () => {
  it('renders the invite form', async () => {
    const page = await html('/admin/settings/users/new');
    expect(page).toContain('id="admin-user-editor-form"');
    expect(page).toContain('name="email"');
  });

  it('invites a staff member and shows the success', async () => {
    const response = await post('/admin/settings/users/new', {
      email: 'new@example.com',
      name: 'New',
    });
    expect(response.status).toBe(200);
    expect(mocks.createAdminStaffUser).toHaveBeenCalledWith({
      email: 'new@example.com',
      name: 'New',
    });
    const page = await response.text();
    expect(page).toContain('Back to settings');
    expect(page).not.toContain('Send invite');
  });

  it('shows a taken email with a 400', async () => {
    mocks.createAdminStaffUser.mockRejectedValueOnce(
      Object.assign(new Error('A user with that email already exists'), {
        code: 'EMAIL_TAKEN',
      })
    );
    const response = await post('/admin/settings/users/new', {
      email: 'ada@example.com',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      'A user with that email already exists'
    );
  });

  it('refuses without the settings permission', async () => {
    mocks.requirePermission.mockRejectedValueOnce(
      Object.assign(new Error('nope'), { code: 'FORBIDDEN' })
    );
    const response = await post('/admin/settings/users/new', {
      email: 'new@example.com',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Forbidden');
    expect(mocks.createAdminStaffUser).not.toHaveBeenCalled();
  });
});

describe('/admin/api-settings', () => {
  it('renders the keys and the webhooks, keys shown', async () => {
    const response = await fetchApp('/admin/api-settings');
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain('<title>API Settings — bermooda Admin</title>');
    expect(panels(page)).toEqual({ keys: false, webhooks: true });
    expect(page).toContain('ERP sync');
    expect(page).toContain('https://hooks.example.com/in');
    expect(islandProps(page, 'ConfirmButton')).toHaveLength(2);
  });

  it('toggles a webhook (audited) and comes back on the webhooks', async () => {
    const response = await post('/admin/api-settings', {
      intent: 'toggle-webhook',
      id: 'sub12345678',
      active: 'true',
    });
    expect(response.status).toBe(200);
    expect(mocks.updateSubscription).toHaveBeenCalledWith('sub12345678', {
      active: false,
    });
    expectCalledWith(
      mocks.recordAdminAudit,
      match.objectContaining({
        user: ADMIN,
        action: 'webhook.updated',
        metadata: { active: false },
      })
    );
    expect(panels(await response.text())).toEqual({
      keys: true,
      webhooks: false,
    });
  });

  it('revokes a key and deletes a webhook', async () => {
    await post('/admin/api-settings', {
      intent: 'revoke-api-key',
      id: 'key12345678',
    });
    expect(mocks.revokeApiKey).toHaveBeenCalledWith('key12345678');
    await post('/admin/api-settings', {
      intent: 'delete-webhook',
      id: 'sub12345678',
    });
    expect(mocks.deleteSubscription).toHaveBeenCalledWith('sub12345678');
    expect(
      mocks.recordAdminAudit.mock.calls.map(({ arguments: [e] }) => e.action)
    ).toEqual(['api_key.revoked', 'webhook.deleted']);
  });

  it('answers a missing id or a failed action with a 400', async () => {
    expect(
      (await post('/admin/api-settings', { intent: 'revoke-api-key' })).status
    ).toBe(400);
    mocks.deleteSubscription.mockRejectedValueOnce(new Error('db down'));
    const response = await post('/admin/api-settings', {
      intent: 'delete-webhook',
      id: 'sub12345678',
    });
    expect(response.status).toBe(400);
    expect(mocks.sendErrorAlert).toHaveBeenCalled();
  });
});

describe('/admin/api-settings/keys/new', () => {
  it('checks the admin scope by default', async () => {
    const page = await html('/admin/api-settings/keys/new');
    const admin = page.match(/<input[^>]*value="admin"[^>]*>/)?.[0];
    expect(admin).toContain('name="scopes"');
    expect(admin).toMatch(/\schecked/);
    expect(page.match(/<input[^>]*value="storefront"[^>]*>/)?.[0]).not.toMatch(
      /\schecked/
    );
  });

  it('creates a key and shows it once', async () => {
    mocks.createApiKey.mockResolvedValue({
      key: 'bm_secret_123',
      record: { id: 'k1' },
    });
    const response = await post('/admin/api-settings/keys/new', {
      label: 'POS',
      scopes: 'admin',
    });
    expect(response.status).toBe(200);
    expectCalledWith(
      mocks.createApiKey,
      match.objectContaining({ label: 'POS', scopes: ['admin'] })
    );
    const page = await response.text();
    expect(page).toContain('bm_secret_123');
    expect(islandProps(page, 'CopyButton')[0].value).toBe('bm_secret_123');
  });

  it('shows a validation error with a 400', async () => {
    const response = await post('/admin/api-settings/keys/new', {
      label: ' ',
      scopes: 'admin',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Label is required');
    expect(mocks.createApiKey).not.toHaveBeenCalled();
  });
});

describe('/admin/api-settings/webhooks/new', () => {
  it('lists the events to subscribe to', async () => {
    const page = await html('/admin/api-settings/webhooks/new');
    expect(page).toContain('name="events" value="order.created"');
  });

  it('adds an endpoint and goes back to the API settings', async () => {
    const response = await post('/admin/api-settings/webhooks/new', {
      url: 'https://hooks.example.com/new',
      secret: 'shh',
      label: 'New',
      events: ['order.created', 'order.paid'],
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/api-settings');
    expect(mocks.createSubscription).toHaveBeenCalledWith({
      url: 'https://hooks.example.com/new',
      secret: 'shh',
      label: 'New',
      events: ['order.created', 'order.paid'],
    });
  });

  it('shows a validation error with a 400', async () => {
    mocks.createSubscription.mockRejectedValueOnce(
      Object.assign(new Error('events must be a non-empty array'), {
        code: 'EVENTS_REQUIRED',
      })
    );
    const response = await post('/admin/api-settings/webhooks/new', {
      url: 'https://hooks.example.com/new',
      secret: 'shh',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('events must be a non-empty array');
  });
});

describe('/admin/loyalty', () => {
  it('renders the settings', async () => {
    const page = await html('/admin/loyalty');
    expect(page).toContain('name="referralBonusPoints"');
    expect(page).toContain('value="100"');
  });

  it('saves the settings and says so', async () => {
    const response = await post('/admin/loyalty', {
      intent: 'save-settings',
      enabled: 'on',
      pointsPerDollar: '2',
      redemptionRateCents: '5',
      referralBonusPoints: '50',
    });
    expect(response.status).toBe(200);
    expect(mocks.updateLoyaltySettings).toHaveBeenCalledTimes(1);
    expect(await response.text()).toContain('Settings saved');
  });

  it('answers an unknown intent with a 400', async () => {
    const response = await post('/admin/loyalty', { intent: 'nope' });
    expect(response.status).toBe(400);
    expect(mocks.updateLoyaltySettings).not.toHaveBeenCalled();
  });
});
