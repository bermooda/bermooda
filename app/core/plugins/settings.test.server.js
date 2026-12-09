import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const settingsGet = fn().mockResolvedValue(null);
const settingsSet = fn().mockResolvedValue(undefined);

await mockModule('#/core/settings/index.server.js', {
  get: settingsGet,
  set: settingsSet,
});

const { decryptSecret, isEncryptedSecret, PASSWORD_SETTING_SET } =
  await import('#/utils/secrets.server.js');
const {
  getPluginSettingSecret,
  loadPluginSettings,
  savePluginSettings,
  savePluginSettingsValues,
} = await import('#/core/plugins/settings.server.js');

describe('plugin settings password fields', () => {
  const previousSecret = process.env.BETTER_AUTH_SECRET;

  beforeEach(() => {
    clearAllMocks();
    process.env.BETTER_AUTH_SECRET = 'test-better-auth-secret-for-unit-tests';
    settingsGet.mockResolvedValue(null);
  });

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.BETTER_AUTH_SECRET;
    } else {
      process.env.BETTER_AUTH_SECRET = previousSecret;
    }
  });

  const manifest = {
    id: '@bermooda/plugin-resend',
    settings: [
      { key: 'apiKey', label: 'API Key', type: 'password' },
      { key: 'fromName', label: 'From Name', type: 'text' },
    ],
  };

  it('redacts password values on load', async () => {
    settingsGet.mockImplementation(async (key) => {
      if (key.endsWith('.apiKey')) return 'enc:v1:fake';
      if (key.endsWith('.fromName')) return 'Shop';
      return null;
    });

    const values = await loadPluginSettings(manifest);
    expect(values.apiKey).toBe(PASSWORD_SETTING_SET);
    expect(values.fromName).toBe('Shop');
  });

  it('encrypts password on save and skips empty password', async () => {
    const formData = new FormData();
    formData.set('apiKey', 're_new_secret');
    formData.set('fromName', 'Store');

    await savePluginSettings(manifest.id, manifest, formData);

    expect(settingsSet).toHaveBeenCalledTimes(2);
    const apiCall = settingsSet.mock.calls.find(({ arguments: [key] }) =>
      key.endsWith('.apiKey')
    );
    expect(apiCall).toBeTruthy();
    expect(isEncryptedSecret(apiCall.arguments[1])).toBe(true);
    expect(decryptSecret(apiCall.arguments[1])).toBe('re_new_secret');

    settingsSet.mockClear();
    const keepForm = new FormData();
    keepForm.set('apiKey', '');
    keepForm.set('fromName', 'Store');
    await savePluginSettings(manifest.id, manifest, keepForm);

    const keys = settingsSet.mock.calls.map(({ arguments: [key] }) => key);
    expect(keys.some((k) => k.endsWith('.apiKey'))).toBe(false);
    expect(keys.some((k) => k.endsWith('.fromName'))).toBe(true);
  });

  it('encrypts password via JSON save and keeps when omitted', async () => {
    await savePluginSettingsValues(manifest.id, manifest, {
      apiKey: 're_json',
      fromName: 'A',
    });
    const apiCall = settingsSet.mock.calls.find(({ arguments: [key] }) =>
      key.endsWith('.apiKey')
    );
    expect(isEncryptedSecret(apiCall.arguments[1])).toBe(true);
    expect(decryptSecret(apiCall.arguments[1])).toBe('re_json');

    settingsSet.mockClear();
    await savePluginSettingsValues(manifest.id, manifest, {
      fromName: 'B',
    });
    expect(
      settingsSet.mock.calls.some(({ arguments: [key] }) =>
        key.endsWith('.apiKey')
      )
    ).toBe(false);
  });

  it('decrypts stored password secrets for providers', async () => {
    const { encryptSecret } = await import('#/utils/secrets.server.js');
    const ciphertext = encryptSecret('re_live');
    settingsGet.mockResolvedValue(ciphertext);

    await expect(
      getPluginSettingSecret('@bermooda/plugin-resend', 'apiKey')
    ).resolves.toBe('re_live');
  });
});
